// Supabase Edge Function: calendar-sync (Silvis Surgical Care call schedule)
// Retargeted from the Davenport (DSG) calendar-sync v14 on 2026-09-22.
//
// Serves a live .ics feed from `schedule_days` (one row per calendar day,
// one 24-hour shift 07:00 -> 07:00 next day, America/Chicago).
//
// Format (2026-09-25, v5 - Faraz: "the calendar looks busy, and 07:00 -> 07:00
// shifts draw across two days"): ALL-DAY by default. Each run of consecutive
// days is ONE all-day event on its start date (DTSTART;VALUE=DATE, DTEND;VALUE=DATE
// = the day after the last day - RFC 5545 exclusive end): per surgeon the same
// role ("Silvis Primary" / "Silvis Backup", a Fri-Sun block is one 3-day bar),
// the group feed the same primary AND backup ("P Burchett \u00b7 B Acton"). The
// exact times are in the DESCRIPTION ("07:00 Fri \u2192 07:00 Mon (Central)"), with
// the Primary / Backup holders. UIDs silvis-<start>-<role>@silvis-call and
// silvis-<start>-group@silvis-call, keyed on the run's START day: a run that
// grows or shrinks at its END keeps its UID and calendars update it in place; a
// new start day is a new UID (the old one disappears - delete + add on the next
// refresh). The Davenport days of east=1 merge the same way (a service week
// Mon-Sat is one bar). ?timed=1 serves the old format byte-for-byte: one
// 07:00 -> 07:00 timed event per day and role, "Silvis Primary Call[ - <Name>]",
// UIDs silvis-<day>-<role>@silvis-call, one all-day Davenport event per busy day.
// The app's own .ics download (helpers.js buildICSEvents) is all-day only and
// writes the same VEVENTs as the default (test/exports.test.js pins it).
//
// URLs:
//   /functions/v1/calendar-sync                 -> full-group feed (every primary + backup)
//   /functions/v1/calendar-sync?surgeon=all     -> same as above
//   /functions/v1/calendar-sync?surgeon=FAK     -> one surgeon's shifts. The param is
//                                                  matched against the roster CODE first
//                                                  (FAK/MAB/BDA/AFP/NF/SRK), then the last
//                                                  name, then the roster id (s1..s6).
//   /functions/v1/calendar-sync?...&timed=1        -> any of these in the old per-day timed format
//   /functions/v1/calendar-sync?surgeon=FAK&east=1
//       -> Item D (2026-09-24): the same per-surgeon feed PLUS one all-day event
//          per Davenport busy day of that surgeon - since 9/25 one per run of
//          consecutive days with the same reason, ?timed=1 keeps one per day -
//          ("Khan - Davenport night" / "- Davenport service week" / "- Davenport weekend" / "- Davenport
//          holiday" / "- Davenport day call" for a one-day day-call override;
//          an en dash between the name and the words) and one all-day event per
//          East vacation range reviewed as away ("Khan - away (Davenport
//          vacation)"), so one Outlook / Google subscription shows where he is
//          every day - for office staff at either site. Sources are the Silvis
//          caches: east_feed (the Davenport weeks, anon-readable) and
//          east_vacation_reviews (decision 'away', authenticated-read: read here
//          with the service role). Works for any roster surgeon whose East
//          feature reads busy days (the app's eastVacationPerson predicate:
//          surgeonRules.<id>.eastFeed.enabled with eastBlocksPrimary or
//          eastBlocksBackup, a code, not an outside surgeon) - today Khan.
//          CHOICES: east=1 without a single surgeon (all / none) and east=1 for
//          a surgeon outside that predicate (Fierce: derived weeks, no busy-day
//          role) answer EXACTLY like today's feed - the flag is ignored, no
//          error, so a pasted URL never breaks a working subscription. The
//          Davenport id of the surgeon is resolved by CODE, never hard-coded:
//          first from an east_forecast row of this project (data.code +
//          data.fakId, written by scripts/east-forecast.js since 9/23), else
//          from the Davenport roster blob read-only with its PUBLIC anon key
//          (the same GET east-feed.js makes from the browser). If neither
//          resolves, or the east_feed / east_vacation_reviews read fails, the
//          east=1 request answers 502 JSON and NOT a feed: a subscription
//          REPLACES its event set on refresh, so a 200 without the East events
//          would silently delete them from the office calendar, while a 5xx
//          leaves the last good copy in place until the next refresh.
//
// TOKEN RACE RETRY (2026-10-26; v8 - deployed 2026-10-27 03:30:11 UTC by Faraz; edge-functions/README.md
// section 3 "2026-10-26 - the PGRST303 retry"): rest() sends the same call again after 1 s, then 3 s, when
// PostgREST answers 401 PGRST303 ("JWT issued at future" - the platform's token race) - the @restRetry block
// above rest(); every other answer as before.
//
// THE DAY COVER (Prompt 43, the second ship - Faraz 2026-12-03; v9 on base v8 - prepared, NOT deployed; edge-functions/README.md
// section 3 "2026-12-04 - the day cover in the calendars, the reminder and the digest"): a day whose row names a day cover
// (schedule_days.day_cover_id / day_cover_start / day_cover_end, revision ad - one of the roster's surgeons takes the DAY part
// of the primary's shift, the primary keeps the rest) shows it. The cover's own feed gets an all-day event of its own per run of
// days he covers with the same hours - "Silvis Day cover 7a-5p", UID silvis-<start>-cover@silvis-call, its first line the day
// part ("07:00 -> 17:00 Mon (Central)"; over several days "07:00 -> 17:00 each day, Mon -> Wed (Central)"). The group feed's
// run is the same primary, backup AND cover (who and when) and names him: "P Fierce \u00b7 D Acton 7a-5p \u00b7 B Philip". Every
// description of a run with a covered day carries, between Primary and Backup, "Day cover: Acton 7a-5p (Fierce keeps 5p-7a)" -
// the primary's and the backup's included, with the days when they differ and "none" for a day without one. ?timed=1: the
// cover gets a timed event for his hours ("Silvis Day cover Call", UID silvis-<day>-cover@silvis-call) and the day's other
// events the same Day cover line. A schedule without a cover - the schedule as it stood before revision ad - is written byte
// for byte as in v8; a run that holds a covered day is drawn anew (the group's run splits at it, its descriptions gain the
// Day cover line).
// A SWAP day (Prompt 44, revision ae - the cover is also the day's backup; the two trade places for the day part): the cover
// keeps both of his events, the day cover's and the backup's, and every description's Backup line says who backs up the day
// part - "Backup: Philip (Fierce backs up 7a-5p)", the app's week rows' words; the group title names the backup of record.
// The reading of a row is the plain-JS '@dayCover' block (inside '@icsCore'; byte-identical in daily-reminder and
// office-notifications; pinned to helpers.js dayCoverOf by test/edge-functions.test.js), and the app's own .ics download
// (helpers.js buildICSEvents) writes the same VEVENTs (test/exports.test.js). The read names the three columns, so this
// version needs revision ad in the database (applied 2026-12-04): without them the read is a 400 and the feed a 502 - a
// subscription keeps its last good copy - never a feed that silently drops the covers.
//
// Deploy (see edge-functions/README.md):
//   supabase functions deploy calendar-sync --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
//
// --no-verify-jwt is CRITICAL: calendar apps (Google, Apple, Outlook) send no
// Authorization header, so the function must be publicly reachable. A DASHBOARD
// deploy re-enables "Verify JWT" (known gotcha) - after ANY deploy verify with an
// unauthenticated GET: expect HTTP 200 and a body starting BEGIN:VCALENDAR.
//
// Data access: reads with the injected service-role key (falls back to the anon
// key; schedule_days and call_schedule_data are anon-readable by design). This
// function performs NO writes and sends NO mail. It never reads contact data.
//
// Differences from Davenport, on purpose:
//   - schedule_weeks (week + slot: dayCall / nights / wknd / holidayCoverage)
//     -> schedule_days (day + role: primary_id / backup_id). No APP feed exists.
//   - Rolling window (PAST_DAYS back, FUTURE_DAYS ahead) instead of the fixed
//     FEED_FLOOR_MONDAY. Davenport's lesson still applies: a subscribed feed
//     REPLACES its event set on refresh, so shrinking PAST_DAYS removes older
//     events from partners' calendars. Change the constants deliberately.
//   - The DST-aware Central -> UTC conversion (centralOffsetHours / icsDate) is
//     kept verbatim; each endpoint of a shift uses its OWN date's offset, so a
//     shift spanning the November fall-back gets the right offset on each end.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const DB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_ANON_KEY") || "";

const PAST_DAYS = 60;       // days before today (Central) included in the feed
const FUTURE_DAYS = 400;    // days after today included in the feed
// All-day runs (the default): rows are read this many days before the window so a
// run that straddles today-PAST_DAYS and started at most RUN_LOOKBACK_DAYS before
// it keeps its real start day (its UID) instead of a start that moves with the
// window every day; runs that end before the window are dropped (endsOnOrAfter).
// LIMIT: a longer run straddling the edge still starts at the read floor, which
// moves daily (a new UID each day, delete + add on each refresh) - not expected
// for a same-role / same-pair Silvis run. ?timed=1 reads exactly the old window.
const RUN_LOOKBACK_DAYS = 14;
// SHIFT_START_HOUR, PRODID and UID_DOMAIN live in the @icsCore block below (plain JS, unit-tested).

// The Davenport (DSG) project, read-only, for ONE read: its roster blob, to
// resolve a roster CODE to a Davenport id when no east_forecast row of this
// project carries it (Item D). The anon key is PUBLIC BY DESIGN (it ships in
// the Davenport PWA and in this repo's east-feed.js); GET only, never a write.
const EAST_PROJECT_URL = "https://xqongyahdnkozqunpwmu.supabase.co";
const EAST_PROJECT_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhxb25neWFoZG5rb3pxdW5wd211Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3Nzg2NDksImV4cCI6MjA5MTM1NDY0OX0.a2p_twcuDAfI_ju-oGzut_NCPNzKjBEbkhVsMGXYyww";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

// ---------------------------------------------------------------------------
// Shared inline helpers (same set in all four Silvis functions; no shared module)
// pad / parseYmd / addDays sit in the @icsCore block below (plain JS).
// ---------------------------------------------------------------------------
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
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

// Every PostgREST read goes through here: a non-2xx NEVER passes as an empty
// result (RLS-blocked reads return 200 + [] silently; a real failure must not).
async function rest(path: string, init: RequestInit = {}): Promise<any> {
  const res = await restFetchWithRetry(() => fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: DB_KEY, Authorization: `Bearer ${DB_KEY}`, "Content-Type": "application/json",
      ...((init.headers as Record<string, string>) || {}),
    },
  }), path.split("?")[0], restSleep);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new HttpError(res.status, `${path.split("?")[0]} read failed: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// Calendar date in America/Chicago for an instant (DST-aware via the tz database).
function centralYmd(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

interface RosterEntry { id: string; name: string; code: string; fullName?: string; active?: boolean; type?: "external"; note?: string }
interface Roster { list: RosterEntry[]; byId: Record<string, RosterEntry>; surgeonRules: Record<string, any> }

// Roster = call_schedule_data.data.roster (ids s1..s6, last name, 3-letter code;
// since Prompt 12 M also outside surgeons: ids x1, x2, ..., type "external",
// written in by hand in the app). EVERY entry is served, whatever its roles,
// type or active flag: an outside surgeon has a feed by his code
// (?surgeon=LOC) and appears by last name in the group feed exactly like a
// pool surgeon - no filter here, keep it that way. The note never reaches a
// calendar (nothing below reads it).
// Names and codes only - the blob carries no contact data by policy.
// surgeonRules (data.surgeonRules) rides along for the East predicate of Item D
// (eastFeedPerson) - nothing else in it is read.
async function loadRoster(): Promise<Roster> {
  const rows = await rest("call_schedule_data?select=data&id=eq.main");
  const raw = rows?.[0]?.data;
  const data = typeof raw === "string" ? JSON.parse(raw) : raw;
  const list: RosterEntry[] = Array.isArray(data?.roster) ? data.roster : [];
  const byId: Record<string, RosterEntry> = {};
  for (const r of list) if (r && r.id) byId[String(r.id)] = r;
  const surgeonRules: Record<string, any> = (data?.surgeonRules && typeof data.surgeonRules === "object") ? data.surgeonRules : {};
  return { list, byId, surgeonRules };
}

// Resolve a roster CODE to the surgeon's DAVENPORT id (FAK is s6 there; never
// hard-code it). 1) an east_forecast row of THIS project carries data.code +
// data.fakId (scripts/east-forecast.js since 9/23; anon-readable, no
// cross-project call); 2) the Davenport roster blob (data.surgeons: [{ id,
// name }], name IS the code), read-only with its public anon key - the read
// east-feed.js makes from the browser. null when neither knows the code; a
// transport / HTTP failure throws (never "no East call").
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

// ---------------------------------------------------------------------------
// ICS core - plain JavaScript between the markers (no type annotations):
// test/edge-functions.test.js extracts the block, evaluates it with new
// Function and builds a real feed from fixture rows (two Silvis days + two
// east_feed days) with no network and no Deno. Everything that shapes an event
// or a line of the .ics lives here; the handler below only fetches.
// test/exports.test.js evaluates it too and pins the app's own .ics download
// (helpers.js buildICSEvents) to buildEvents' all-day output, VEVENT for VEVENT.
// ---------------------------------------------------------------------------
// @icsCore-mirror-start
const SHIFT_START_HOUR = 7; // 07:00 Central -> 07:00 Central next day
const PRODID = "-//Silvis Call Schedule//EN";
const UID_DOMAIN = "silvis-call";
const ROLE_LABEL = { primary: "Primary", backup: "Backup" };
const pad = (n) => String(n).padStart(2, "0");

function parseYmd(s) {
  const p = String(s).split("-").map(Number);
  return [p[0], p[1], p[2]];
}

function addDays(s, days) {
  const [y, m, d] = parseYmd(s);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

// America/Chicago UTC offset in hours (5 during CDT, 6 during CST) for a given
// local calendar date - DST-aware, derived from the runtime's tz database, NOT
// a hardcoded constant. Probes 17:00 UTC (late morning in Chicago either
// season, well clear of the 2am DST switch) and reads back the local hour: the
// difference from 17 IS the offset. (Kept verbatim from Davenport v11+.)
function centralOffsetHours(y, m, d) {
  const probe = new Date(Date.UTC(y, m - 1, d, 17, 0, 0));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago", hour: "2-digit", hour12: false,
  }).formatToParts(probe);
  const hourPart = parts.find((p) => p.type === "hour");
  let localHour = parseInt(hourPart ? hourPart.value : "0", 10);
  if (localHour === 24) localHour = 0;
  return 17 - localHour; // 17-12=5 (CDT), 17-11=6 (CST)
}

// Format a LOCAL America/Chicago wall-clock time as an absolute UTC ICS stamp
// (YYYYMMDDTHHMMSSZ). Date.UTC normalizes any hour rollover the offset introduces.
function icsDate(y, m, d, h, min) {
  const utc = new Date(Date.UTC(y, m - 1, d, (h || 0) + centralOffsetHours(y, m, d), min || 0, 0));
  return `${utc.getUTCFullYear()}${pad(utc.getUTCMonth() + 1)}${pad(utc.getUTCDate())}T${pad(utc.getUTCHours())}${pad(utc.getUTCMinutes())}00Z`;
}

// Escape ICS text (RFC 5545 3.3.11)
function esc(text) {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

// Fold long content lines at 75 octets (RFC 5545 3.1) - notes can be long.
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = "";
  let curLen = 0;
  for (const ch of line) {
    const l = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74;
    if (curLen + l > limit) { out.push(cur); cur = " " + ch; curLen = 1 + l; }
    else { cur += ch; curLen += l; }
  }
  if (cur) out.push(cur);
  return out.join("\r\n");
}

// ---------------------------------------------------------------------------
// The day cover (Prompt 43, the second ship - 12/4): how a schedule_days row's three cover columns are read. Plain
// JavaScript between the markers, byte-identical in calendar-sync (here, inside '@icsCore'), daily-reminder and
// office-notifications: test/edge-functions.test.js extracts the three copies, checks they match, evaluates the block
// and pins it to the app's own reading - dcOfRow(row) answers what helpers.js dayCoverOf(dayRowToAssignment(row))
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

// ?timed=1 - the format served until 2026-09-25, kept byte-for-byte (pinned by
// test/edge-functions.test.js against the captured v4 output):
// One event per filled role per day. Null slots are skipped (an OPEN day is
// not a calendar entry). A day covered outside the roster (external_cover) has
// primary_id null: no primary event, but the backup event's description names
// the cover so the backup surgeon knows who is in house.
// A day with a DAY COVER (v9): between the primary's and the backup's events the cover gets one of his own for his
// hours - "Silvis Day cover Call[ - <Name>]", UID silvis-<day>-cover@silvis-call, "Shift: 07:00 to 17:00 (Central)" -
// and all three descriptions carry "Day cover: Acton 7a-5p (Fierce keeps 5p-7a)" after the Primary line. The primary's
// event keeps its 07:00 -> 07:00 times: the shift is his, the description says who has the day part. On a SWAP day (the
// cover is also the backup - Prompt 44) the backup's event keeps its 07:00 -> 07:00 times too, beside the cover's, and every
// Backup line reads "Backup: Philip (Fierce backs up 7a-5p)".
// rows: schedule_days rows { day, primary_id, backup_id, external_cover, day_cover_id, day_cover_start, day_cover_end } (the day's internal note is never read - Faraz 9/25: it never reaches a subscriber's calendar);
// roster: { byId }; onlyId: a roster id or null (the group feed).
function buildTimedEvents(rows, roster, onlyId) {
  const events = [];
  const nameOf = (id) => {
    if (!id) return "OPEN";
    const r = roster.byId[id];
    if (r) return r.name;
    console.warn(`[calendar-sync] id "${id}" not in roster - rendered as-is`);
    return id;
  };
  for (const row of rows) {
    const day = typeof row.day === "string" ? row.day.slice(0, 10) : String(row.day);
    const [y, m, d] = parseYmd(day);
    const next = addDays(day, 1);
    const [ny, nm, nd] = parseYmd(next);
    const primaryLabel = row.primary_id
      ? nameOf(row.primary_id)
      : (row.external_cover ? `${row.external_cover} (external cover)` : "OPEN");
    const backupLabel = nameOf(row.backup_id);
    const cover = dcOfRow(row);
    // looked up once a day (a cover off the roster logs once; a swap's cover is the backup, looked up just above)
    const coverName = cover ? (cover.id === row.backup_id ? backupLabel : nameOf(cover.id)) : "";
    const coverLine = cover ? `Day cover: ${coverName} ${dcHours(cover.start, cover.end)} (${primaryLabel} keeps ${dcKeeps(cover.start, cover.end)})` : null;
    // on a SWAP day (Prompt 44 - the cover is also the backup) the Backup line says who backs up the day part too
    const backupLine = `Backup: ${backupLabel}` + (cover && dcIsSwap(row) ? ` (${primaryLabel} backs up ${dcHours(cover.start, cover.end)})` : "");

    for (const role of (cover ? ["primary", "cover", "backup"] : ["primary", "backup"])) {
      const id = role === "primary" ? row.primary_id : role === "cover" ? cover.id : row.backup_id;
      if (!id) continue;
      if (onlyId && id !== onlyId) continue;
      const name = role === "cover" ? coverName : nameOf(id);
      const label = role === "cover" ? "Day cover" : ROLE_LABEL[role];
      const summary = onlyId
        ? `Silvis ${label} Call`
        : `Silvis ${label} Call - ${name}`;
      const descLines = [`Primary: ${primaryLabel}`];
      if (coverLine) descLines.push(coverLine);
      descLines.push(backupLine);
      descLines.push(role === "cover" ? `Shift: ${cover.start} to ${cover.end} (Central)` : "Shift: 07:00 to 07:00 next day (Central)");
      const sm = role === "cover" ? dcMinutes(cover.start) : 0, em = role === "cover" ? dcMinutes(cover.end) : 0;
      events.push({
        uid: `silvis-${day}-${role}@${UID_DOMAIN}`,   // stable per day + role
        allDay: false,
        start: role === "cover" ? icsDate(y, m, d, Math.floor(sm / 60), sm % 60) : icsDate(y, m, d, SHIFT_START_HOUR, 0),
        end: role === "cover" ? icsDate(y, m, d, Math.floor(em / 60), em % 60) : icsDate(ny, nm, nd, SHIFT_START_HOUR, 0),
        summary,
        desc: descLines.join("\n"),
      });
    }
  }
  return events;
}

// ---------------------------------------------------------------------------
// ALL-DAY RUNS - the default since 2026-09-25 (Faraz: "the calendar looks busy,
// and 07:00 -> 07:00 shifts draw across two days"). One ALL-DAY event per RUN
// of consecutive calendar days:
//   per surgeon (?surgeon=CODE): the same role for that surgeon, titled
//     "Silvis Primary" / "Silvis Backup";
//   full group: the same primary AND the same backup, titled
//     "P Burchett \u00b7 B Acton" (last names; an empty slot reads OPEN, an
//     external cover "<name> (external cover)"). A day with neither a
//     primary_id nor a backup_id is no event (as before) and ends the run.
// DTSTART;VALUE=DATE = the first day, DTEND;VALUE=DATE = the day after the last
// day (RFC 5545: the end date is exclusive).
// DESCRIPTION: "07:00 Fri \u2192 07:00 Mon (Central)" (the weekday of the first
// day, the weekday of the day after the last day; a run of 7+ days adds each
// date, "07:00 Mon 1/4 -> 07:00 Mon 1/11"), then "Primary: <name>" and
// "Backup: <name>"; when a holder changes inside the run that line lists each
// holder with its days, M/D or M/D-M/D: "Backup: 10/9-10/10 Acton, 10/11 Philip".
// UIDs: silvis-<start>-<role>@silvis-call (per surgeon) and
// silvis-<start>-group@silvis-call (group), keyed on the run's START day: a run
// that grows or shrinks at its END keeps its UID and a subscribed calendar
// updates it in place. When the START day changes (a day added before it, its
// first day traded away) the run gets a new UID and the old UID disappears from
// the feed: a subscription deletes the old event and adds the new one on its
// next refresh - accepted, the calendar still ends up right. The per-surgeon
// UID has the old per-day shape, so on the switch a run's first day updates in
// place and the old events of its other days drop out.
// ---------------------------------------------------------------------------
const WEEKDAY_ABBR = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function weekdayOf(s) {
  const [y, m, d] = parseYmd(s);
  return WEEKDAY_ABBR[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}
function mdOf(s) {
  const [, m, d] = parseYmd(s);
  return `${m}/${d}`;
}
const compactYmd = (s) => String(s).replace(/-/g, "");
// "07:00 Fri \u2192 07:00 Mon (Central)" for a run first..last (its last shift ends 07:00 the day after last)
// A run of 7 days or more names its dates as well ("07:00 Mon 1/4 -> 07:00 Mon 1/11"): the
// weekdays alone would read Mon -> Mon. Up to 6 days the weekdays are unambiguous.
function runTimesLine(first, last) {
  const end = addDays(last, 1);
  const dated = addDays(first, 7) <= end;
  const at = (s) => (dated ? `${weekdayOf(s)} ${mdOf(s)}` : weekdayOf(s));
  return `07:00 ${at(first)} \u2192 07:00 ${at(end)} (Central)`;
}
// "Backup: Acton" when one holder covers the whole run, else "Backup: 10/9-10/10 Acton, 10/11 Philip".
// days: [{ day, name }] in date order, consecutive.
function runHolderLine(label, days) {
  const groups = [];
  for (const x of days) {
    const g = groups[groups.length - 1];
    if (g && g.name === x.name) g.last = x.day;
    else groups.push({ first: x.day, last: x.day, name: x.name });
  }
  if (groups.length === 1) return `${label}: ${groups[0].name}`;
  return `${label}: ` + groups.map((g) => (g.first === g.last ? mdOf(g.first) : `${mdOf(g.first)}-${mdOf(g.last)}`) + " " + g.name).join(", ");
}
// The day cover's own first line (v9): the day part itself - "07:00 \u2192 17:00 Mon (Central)" for one day, over several
// "07:00 \u2192 17:00 each day, Mon \u2192 Wed (Central)" (first day to LAST day; the dates as well from 7 days on, like
// runTimesLine). start / end: "HH:MM".
function coverTimesLine(first, last, start, end) {
  if (first === last) return `${start} \u2192 ${end} ${weekdayOf(first)} (Central)`;
  const dated = addDays(first, 7) <= addDays(last, 1);
  const at = (s) => (dated ? `${weekdayOf(s)} ${mdOf(s)}` : weekdayOf(s));
  return `${start} \u2192 ${end} each day, ${at(first)} \u2192 ${at(last)} (Central)`;
}
// rows: schedule_days rows { day, primary_id, backup_id, external_cover, day_cover_id, day_cover_start, day_cover_end }
// (any order; the note is never read); roster: { byId }; onlyId: a roster id or null (the group feed).
// -> [{ uid, allDay: true, start, end, summary, desc }]
// THE DAY COVER (v9; dcOfRow is the one reading): per surgeon the days he COVERS with the same hours are a run of their
// own ("Silvis Day cover 7a-5p", UID silvis-<start>-cover@silvis-call, coverTimesLine first); the group's run is the same
// primary, backup AND cover (who and when), titled "P Fierce \u00b7 D Acton 7a-5p \u00b7 B Philip"; every description of a run
// with a covered day carries "Day cover: Acton 7a-5p (Fierce keeps 5p-7a)" between Primary and Backup (the days when
// they differ, "none" for a day without one). A run without a covered day is written exactly as in v8. A SWAP day's
// Backup line (Prompt 44 - the cover is also the backup) says who backs up the day part: "Philip (Fierce backs up 7a-5p)".
function buildEvents(rows, roster, onlyId) {
  const nameOf = (id) => {
    if (!id) return "OPEN";
    const r = roster.byId[id];
    if (r) return r.name;
    console.warn(`[calendar-sync] id "${id}" not in roster - rendered as-is`);
    return id;
  };
  const days = rows.map((row) => {
    const cover = dcOfRow(row);
    const primaryName = row.primary_id ? nameOf(row.primary_id) : (row.external_cover ? `${row.external_cover} (external cover)` : "OPEN");
    const coverHours = cover ? dcHours(cover.start, cover.end) : "";
    const coverName = cover ? nameOf(cover.id) : "";   // looked up once a day (a cover off the roster logs once)
    const backupName = cover && row.backup_id === cover.id ? coverName : nameOf(row.backup_id);   // a swap's backup is its cover: not looked up twice
    return {
      day: typeof row.day === "string" ? row.day.slice(0, 10) : String(row.day),
      primaryId: row.primary_id || null,
      backupId: row.backup_id || null,
      // the group run key of the primary: the id, else the external cover's text, else nothing
      primaryKey: row.primary_id ? "id:" + row.primary_id : (row.external_cover ? "ext:" + row.external_cover : ""),
      primaryName,
      backupName,
      // the Backup line's name: on a SWAP day (Prompt 44 - the cover is also the backup) it says who backs up the day part,
      // "Philip (Fierce backs up 7a-5p)" - the app's week rows' words; every other day, the backup's name as before
      backupText: dcIsSwap(row) ? `${backupName} (${primaryName} backs up ${coverHours})` : backupName,
      coverId: cover ? cover.id : null,
      coverKey: cover ? cover.id + "|" + cover.start + "|" + cover.end : "",
      coverTimes: cover ? cover.start + "|" + cover.end : "",
      coverStart: cover ? cover.start : "",
      coverEnd: cover ? cover.end : "",
      coverName,
      coverHours,
      coverText: cover ? `${coverName} ${coverHours} (${primaryName} keeps ${dcKeeps(cover.start, cover.end)})` : "none",
    };
  }).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const pairKey = (d) => d.primaryKey + "|" + (d.backupId || "") + "|" + d.coverKey;
  const holderOf = (d, role) => (role === "primary" ? d.primaryId : role === "cover" ? d.coverId : d.backupId);
  const runs = [];
  const current = {}; // "primary" / "cover" / "backup" (per surgeon) or "group" -> the run being extended
  for (const d of days) {
    const keys = onlyId
      ? ["primary", "cover", "backup"].filter((role) => holderOf(d, role) === onlyId)
      : ((d.primaryId || d.backupId) ? ["group"] : []);
    for (const key of keys) {
      const cur = current[key];
      const same = key === "group" ? cur && cur.pair === pairKey(d) : key === "cover" ? cur && cur.times === d.coverTimes : true;
      if (cur && cur.last === addDays(d.day, -1) && same) {
        cur.last = d.day;
        cur.days.push(d);
      } else {
        const run = { key, first: d.day, last: d.day, pair: pairKey(d), times: d.coverTimes, days: [d] };
        runs.push(run);
        current[key] = run;
      }
    }
  }
  // runs are created in date order of their first day (primary before backup on a shared first day)
  return runs.map((r) => {
    const first = r.days[0];
    const lines = [
      r.key === "cover" ? coverTimesLine(r.first, r.last, first.coverStart, first.coverEnd) : runTimesLine(r.first, r.last),
      runHolderLine("Primary", r.days.map((x) => ({ day: x.day, name: x.primaryName }))),
    ];
    if (r.days.some((x) => x.coverId)) lines.push(runHolderLine("Day cover", r.days.map((x) => ({ day: x.day, name: x.coverText }))));
    lines.push(runHolderLine("Backup", r.days.map((x) => ({ day: x.day, name: x.backupText }))));
    return {
      uid: `silvis-${r.first}-${r.key}@${UID_DOMAIN}`,   // stable per start day + role ("group" for the pair)
      allDay: true,
      start: compactYmd(r.first),
      end: compactYmd(addDays(r.last, 1)),
      summary: onlyId
        ? (r.key === "cover" ? `Silvis Day cover ${first.coverHours}` : `Silvis ${ROLE_LABEL[r.key]}`)
        : `P ${first.primaryName}${first.coverId ? ` \u00b7 D ${first.coverName} ${first.coverHours}` : ""} \u00b7 B ${first.backupName}`,
      desc: lines.join("\n"),
    };
  });
}

// The all-day events that reach the feed window: a run whose last day is on or
// after `from` is kept WHOLE (the handler reads RUN_LOOKBACK_DAYS before the
// window, so a run straddling today-60 that started at most RUN_LOOKBACK_DAYS
// before it keeps its real start day and UID instead of a start that moves every
// day; a longer one still starts at the read floor); a run that ended before
// `from` is dropped.
function endsOnOrAfter(events, from) {
  const floor = compactYmd(from);
  return events.filter((e) => e.end > floor);
}

// Item D: the East entries (eastEntries, @eastCalendar block) as all-day events,
// consecutive busy days with the SAME reason merged into one bar (a service week
// Mon-Sat is one event; the digest collapses the same runs, eastDigestLines).
// DTSTART;VALUE=DATE = the first day, DTEND;VALUE=DATE = the day after the last;
// the description names the reason, or - when the days of the run differ (a
// night inside a service week) - each day group's reasons on its own line.
// UIDs east-<CODE>-<first day>-<reason>@silvis-call (a run growing / shrinking
// at its end updates in place; a new first day or a higher-precedence reason is
// a new UID - delete + add) and east-<CODE>-away-<start>-<end>@silvis-call
// (one event per away range, unchanged).
function eastIcsEvents(entries, code) {
  const runs = [];
  ((entries && entries.busy) || []).forEach((e) => {
    const cur = runs[runs.length - 1];
    if (cur && cur.reason === e.reason && addDays(cur.last, 1) === e.day) { cur.last = e.day; cur.items.push(e); }
    else runs.push({ first: e.day, last: e.day, reason: e.reason, title: e.title, items: [e] });
  });
  const out = runs.map((r) => {
    const groups = [];
    r.items.forEach((e) => {
      const g = groups[groups.length - 1];
      if (g && g.detail === e.detail) g.last = e.day;
      else groups.push({ first: e.day, last: e.day, detail: e.detail });
    });
    const call = groups.length === 1
      ? "Davenport (East) call: " + groups[0].detail
      : "Davenport (East) call:\n" + groups.map((g) => (g.first === g.last ? mdOf(g.first) : mdOf(g.first) + "-" + mdOf(g.last)) + " " + g.detail).join("\n");
    return {
      uid: `east-${code}-${r.first}-${r.reason}@${UID_DOMAIN}`,
      allDay: true,
      start: compactYmd(r.first),
      end: compactYmd(addDays(r.last, 1)),
      summary: r.title,
      desc: call + "\nSource: the Davenport schedule as cached in the Silvis East feed",
    };
  });
  ((entries && entries.away) || []).forEach((a) => out.push({
    uid: `east-${code}-away-${a.start}-${a.end}@${UID_DOMAIN}`,
    allDay: true,
    start: compactYmd(a.start),
    end: compactYmd(a.endExclusive),
    summary: a.title,
    desc: "Davenport (East) vacation, reviewed as away in the Silvis app",
  }));
  return out;
}

// ?timed=1 - the Davenport side as served until 2026-09-25 (kept byte-for-byte):
// one all-day event per busy day. DTSTART;VALUE=DATE = the day, DTEND;VALUE=DATE
// = the next day (exclusive); UIDs east-<CODE>-<date>-<reason>@silvis-call and
// east-<CODE>-away-<start>-<end>@silvis-call - stable per day + first reason /
// per range, so a refresh updates in place and never duplicates.
function eastIcsDayEvents(entries, code) {
  const out = [];
  const ymd = (s) => String(s).replace(/-/g, "");
  ((entries && entries.busy) || []).forEach((e) => out.push({
    uid: `east-${code}-${e.day}-${e.reason}@${UID_DOMAIN}`,
    allDay: true,
    start: ymd(e.day),
    end: ymd(e.end),
    summary: e.title,
    desc: "Davenport (East) call: " + e.detail + "\nSource: the Davenport schedule as cached in the Silvis East feed",
  }));
  ((entries && entries.away) || []).forEach((a) => out.push({
    uid: `east-${code}-away-${a.start}-${a.end}@${UID_DOMAIN}`,
    allDay: true,
    start: ymd(a.start),
    end: ymd(a.endExclusive),
    summary: a.title,
    desc: "Davenport (East) vacation, reviewed as away in the Silvis app",
  }));
  return out;
}

// events: [{ uid, allDay, start, end, summary, desc }]; an all-day event
// carries YYYYMMDD dates and is written as DTSTART;VALUE=DATE / DTEND;VALUE=DATE.
function generateICS(events, title) {
  // DTSTAMP is "when generated" and is ALREADY UTC - format directly, do NOT
  // route through icsDate (which converts a Central wall-clock to UTC).
  const now = new Date();
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PRODID}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(title)}`,
    "X-WR-TIMEZONE:America/Chicago",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const ev of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.uid}`,
      `DTSTAMP:${stamp}`,
      ev.allDay ? `DTSTART;VALUE=DATE:${ev.start}` : `DTSTART:${ev.start}`,
      ev.allDay ? `DTEND;VALUE=DATE:${ev.end}` : `DTEND:${ev.end}`,
      fold(`SUMMARY:${esc(ev.summary)}`),
      fold(`DESCRIPTION:${esc(ev.desc)}`),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
// @icsCore-mirror-end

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

interface DayRow {
  day: string;
  primary_id: string | null;
  backup_id: string | null;
  external_cover: string | null;
  // revision ad (the day cover): all three null on a day without one
  day_cover_id: string | null;
  day_cover_start: string | null;
  day_cover_end: string | null;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "GET") {
    return json(405, { error: "method not allowed - this feed is GET only" }, { Allow: "GET, OPTIONS" });
  }
  if (!SUPABASE_URL || !DB_KEY) {
    console.error("[calendar-sync] SUPABASE_URL / key not injected");
    return json(500, { error: "function misconfigured: SUPABASE_URL or database key missing" });
  }

  try {
    const url = new URL(req.url);
    const surgeonParam = (url.searchParams.get("surgeon") || "").trim();
    const eastParam = (url.searchParams.get("east") || "").trim().toLowerCase();
    const eastWanted = eastParam === "1" || eastParam === "true" || eastParam === "yes";
    // 2026-09-25: all-day runs are the default; ?timed=1 serves the old format
    // (one 07:00 -> 07:00 event per day and role, the old titles and UIDs).
    const timedParam = (url.searchParams.get("timed") || "").trim().toLowerCase();
    const timed = timedParam === "1" || timedParam === "true" || timedParam === "yes";

    const today = centralYmd();
    const from = addDays(today, -PAST_DAYS);
    const to = addDays(today, FUTURE_DAYS);
    const readFrom = addDays(from, -RUN_LOOKBACK_DAYS);

    const roster = await loadRoster();
    // v9: the three day-cover columns ride in the same read (revision ad). A database without them answers 400, which
    // rest() throws - a 502 below, never a feed without the covers.
    const rows: DayRow[] = (await rest(
      `schedule_days?select=day,primary_id,backup_id,external_cover,day_cover_id,day_cover_start,day_cover_end&day=gte.${readFrom}&day=lte.${to}&order=day.asc`,
    )) || [];

    let onlyId: string | null = null;
    let who: RosterEntry | null = null;
    let title = "Silvis Call - All";
    if (surgeonParam && surgeonParam.toLowerCase() !== "all") {
      const q = surgeonParam.toLowerCase();
      // Match order: CODE (what the app's subscribe URL sends), then last name,
      // then the raw roster id as a last resort. The schedule stores ids.
      who = roster.list.find((r) => String(r.code || "").toLowerCase() === q)
        || roster.list.find((r) => String(r.name || "").toLowerCase() === q)
        || roster.list.find((r) => String(r.id || "").toLowerCase() === q)
        || null;
      if (!who) {
        console.warn(`[calendar-sync] surgeon param did not resolve (roster size ${roster.list.length})`);
        return json(404, { error: `surgeon "${surgeonParam}" not found - use a roster code such as FAK` });
      }
      onlyId = String(who.id);
      title = `Silvis Call - ${who.name}`;
    }

    // All-day runs over the rows from readFrom, cut back to the runs that reach the
    // window; ?timed=1 builds the old per-day events over exactly the old window.
    let events = timed
      ? buildTimedEvents(rows.filter((r) => String(r.day).slice(0, 10) >= from), roster, onlyId)
      : endsOnOrAfter(buildEvents(rows, roster, onlyId), from);
    let eastCount = 0;
    // Item D: east=1 adds the Davenport side for ONE surgeon whose East feature
    // reads busy days (eastFeedPerson). Anything else leaves the feed exactly as
    // above (the header says why). A failure here is a 502 through the catch
    // below, never a feed without the East events; a missing service role is a
    // direct 500 like the top-of-handler configuration check.
    if (eastWanted && who && onlyId && eastFeedPerson(who, (roster.surgeonRules[onlyId] || {}).eastFeed)) {
      if (!Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) {
        return json(500, { error: "east=1 needs the service role (east_vacation_reviews is authenticated-read) - key not injected" });
      }
      const code = String(who.code).toUpperCase();
      const [eastId, feedRows, reviews] = await Promise.all([
        resolveEastId(code),
        rest("east_feed?select=week_monday,data&order=week_monday.asc"),
        rest(`east_vacation_reviews?select=person_id,start,end,decision&person_id=eq.${encodeURIComponent(onlyId)}&decision=eq.away`),
      ]);
      if (!eastId) throw new HttpError(502, `East id for ${code} unresolved (no east_forecast row names it and the Davenport roster has no ${code}) - the combined feed is withheld rather than served without the Davenport events`);
      const weeks = (Array.isArray(feedRows) ? feedRows : []).map((r: any) => ({ weekMonday: String(r.week_monday).slice(0, 10), data: typeof r.data === "string" ? JSON.parse(r.data) : (r.data || {}) }));
      const reviewList = Array.isArray(reviews) ? reviews : [];
      // merged same-reason runs by default (read from readFrom, cut like the Silvis runs); ?timed=1: one event per busy day
      const eastEvents = timed
        ? eastIcsDayEvents(eastEntries({ lastName: who.name, code, rosterId: onlyId, eastId, weeks, reviews: reviewList, from, to }), code)
        : endsOnOrAfter(eastIcsEvents(eastEntries({ lastName: who.name, code, rosterId: onlyId, eastId, weeks, reviews: reviewList, from: readFrom, to }), code), from);
      eastCount = eastEvents.length;
      events = events.concat(eastEvents);
      title = `Silvis + Davenport - ${who.name}`;
    }
    console.log(`[calendar-sync] feed=${onlyId || "all"} format=${timed ? "timed" : "all-day"} east=${eastWanted ? (eastCount ? "on" : "off") : "no"} days=${rows.length} events=${events.length} (east ${eastCount}) window=${from}..${to}`);

    // A zero-event calendar is still valid ICS, so a subscription stays healthy
    // and simply shows nothing until data appears.
    return new Response(generateICS(events, title), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "text/calendar; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (e) {
    const status = e instanceof HttpError ? 502 : 500;
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[calendar-sync] error: ${message}`);
    return json(status, { error: message, upstream_status: e instanceof HttpError ? e.status : undefined });
  }
});
