// Silvis Call Schedule - East (Davenport) feed, READ-ONLY.
//
// Reads the Davenport app's Supabase project (schedule_weeks + the roster in
// call_schedule_data) with that project's PUBLIC anon key and derives, for the
// Silvis generator:
//   - Khan's East-busy days   (deriveKhanBusyDays)  -> blocks Silvis PRIMARY only
//   - Fierce's derived weeks  (deriveFierceWeeks)   -> Silvis primary/backup locks
//   - East vacations (Prompt 15 part 1a): the Davenport time_off rows, kind
//     'vacation' only, of any roster surgeon with an East code (fetchEastWeeks
//     opts.vacationCodes -> attachVacationsToWeeks -> east_feed data.vacations:
//     [{ code, start, end }]; read back with eastVacations(rows, code))
//   - the East week lists (Prompt 34, Faraz 11/11): the two lists of Mondays the
//     Davenport blob keeps behind isBackup / isFierceBackup, for the weeks
//     Davenport has NOT published yet (fetchEastWeeks .lists -> eastListsPlan ->
//     eastAttachLists -> east_feed data.eastLists on every row a refresh writes; read
//     back by deriveFierceWeeks: a published week, then the lists, then Setup's
//     stated weeks)
//
// Loaded in the browser as a classic script (config -> helpers -> rules ->
// east-feed -> generator), so every top-level name here is prefixed east/ef and
// must not collide with helpers.js / config.js / rules.js (fmt, parse, addD,
// monOf, DAY_HDR, MO ...). Also require()-able from Node (tests, scripts).
//
// Contract (guide section 7): a FAILED fetch must never look like "no East
// call" - fetchEastWeeks throws on any non-2xx; callers keep their cache and
// warn. Nothing in this file writes to the Davenport project, ever.

// The Davenport project URL and anon key, copied from the public repo's
// config.js (github.com/fkhan628/Call-Schedule-App). The anon key is PUBLIC BY
// DESIGN (it ships in the Davenport PWA); its tables are anon-readable under
// RLS. We use it for GET only. We never write to that project.
const EAST_PROJECT = {
  url: "https://xqongyahdnkozqunpwmu.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhxb25neWFoZG5rb3pxdW5wd211Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3Nzg2NDksImV4cCI6MjA5MTM1NDY0OX0.a2p_twcuDAfI_ju-oGzut_NCPNzKjBEbkhVsMGXYyww",
  note: "Davenport (DSG) project. Public anon key, read-only use. Never write to this project.",
};

// Davenport week-row shape (davenport-ref/generator.js ~line 825, plus the
// app-added dayCallOverrides map):
//   { dayCall, nights:{mon,tue,wed,thu,wknd}, off, isBackup, isFierceBackup,
//     holidayCoverage: { "YYYY-MM-DD": { surgeonId, ... } } | null,
//     dayCallOverrides?: { "YYYY-MM-DD": surgeonId } }
// - dayCall    = the service week, Mon..Sat (Sat 07:00 -> Sun 07:00 is his)
// - nights.mon..thu = that weeknight
// - nights.wknd = Friday night AND Sunday (NOT Saturday day)
// - isBackup        = Fierce is East PRIMARY that week (the Davenport group is backup)
// - isFierceBackup  = Fierce is East BACKUP that week
// - flags may be undefined on old rows; ids are DAVENPORT ids (FAK is s6 there):
//   always resolve FAK by roster code, never hard-code the id.

// ---- private date helpers (local-time, same convention as helpers.js) ----
function efPad2(n) { return (n < 10 ? "0" : "") + n; }
function efFmt(d) { return d.getFullYear() + "-" + efPad2(d.getMonth() + 1) + "-" + efPad2(d.getDate()); }
function efParse(s) { const p = String(s).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function efAddD(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
function efIsDateStr(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
function efDayOffsets(mondayStr) {
  // Mon..Sun date strings for a week, index 0..6.
  const m = efParse(mondayStr);
  const out = [];
  for (let i = 0; i < 7; i++) out.push(efFmt(efAddD(m, i)));
  return out;
}

// ---- HTTP (GET only) ----
function eastHeaders() {
  return { apikey: EAST_PROJECT.anonKey, Authorization: "Bearer " + EAST_PROJECT.anonKey, Accept: "application/json" };
}
// GET {url}/rest/v1/{pathAndQuery}; throws on non-2xx or a non-array body.
// Exported so scripts/east-forecast.js reuses the same read path.
async function eastGetJson(pathAndQuery) {
  const f = (typeof globalThis !== "undefined" && globalThis.fetch) ? globalThis.fetch : null;
  if (!f) throw new Error("east-feed: fetch is not available in this runtime");
  const url = EAST_PROJECT.url + "/rest/v1/" + pathAndQuery;
  const res = await f(url, { method: "GET", headers: eastHeaders() });
  if (!res.ok) {
    let body = "";
    try { body = (await res.text()).slice(0, 200); } catch (e) { /* ignore */ }
    throw new Error("east-feed: GET " + pathAndQuery + " failed: HTTP " + res.status + " " + body);
  }
  const json = await res.json();
  if (!Array.isArray(json)) throw new Error("east-feed: GET " + pathAndQuery + " returned a non-array body");
  return json;
}

// Resolve a roster CODE to its Davenport id from the Davenport roster
// (data.surgeons = [{id,name}] where name IS the 3-letter code). Never
// hard-code an id, and no default code (audit RG-8, 9/23): a missing or empty
// code resolves to null. The name keeps its historical "Fak" for the callers.
function eastResolveFakId(roster, code) {
  const want = String(code || "").toUpperCase();
  if (!want) return null;
  const hit = (roster || []).find(s => s && typeof s.name === "string" && s.name.toUpperCase() === want);
  return hit ? hit.id : null;
}

// fetchEastWeeks(fromMonday, toMonday, opts)
//   opts.codes: roster CODES to resolve to Davenport ids (audit RG-8, 9/23) -
//     idsByCode / codesUnresolved in the result; no code is required and none
//     is assumed (a roster without a given code is reported, never thrown - the
//     app treats an unresolved id as "East days unknown"). vacationCodes are
//     resolved the same way and appear in both maps.
//   opts.vacationCodes: roster CODES (e.g. ["FAK"]) whose Davenport time_off
//     VACATIONS are read in the same refresh (Prompt 15 part 1a). Default [] =
//     no time_off read (scripts that only want the roster are unchanged).
//   opts.vacationsTo: YYYY-MM-DD, the inclusive END of the time_off read
//     (start_date <= it). Default: the weeks window's Sunday + 365 days. The
//     time_off read does not depend on what Davenport has published, and
//     vacations reach much further than the published weeks (Generate offers
//     12-month presets after the milestone), so it gets its own horizon
//     (review E1 finding 2, 9/23); a value before the window's Sunday, or a
//     malformed one, falls back to the default.
//   -> { weeks:[{ weekMonday, data }], roster:[{id,name}], fetchedAt,
//        idsByCode: { CODE: davenportId }, codesUnresolved: [CODE],   // codes + vacationCodes
//        fakId,                          // deprecated alias: the FIRST requested code's id, or null
//        vacations: { CODE: [{ start, end }] } | null,   // merged, sorted
//        vacationsError: string | null, vacationsTo,
//        vacationIdsByCode: { CODE: davenportId }, vacationCodesUnresolved: [CODE],
//        lists: eastListsFromBlob(the roster blob) }     // Prompt 34: the two week lists, from the blob this already reads
// Throws on any transport/HTTP failure of the weeks or the roster (never
// resolves to "no East call"). The time_off read is a SEPARATE step: each code
// is resolved to its Davenport id through the roster blob (by code, never a
// hard-coded id), kind = 'vacation' only (no-call days are a Davenport
// concept), rows overlapping [fromMonday, vacationsTo]. Its failure leaves
// vacations null + vacationsError set - unknown, never "no vacations" - while
// the weeks still come back; the caller keeps each week's cached list
// (keepCachedVacations) and names the failure. A 200 with [] is a real "no
// vacations in the window" (an RLS-blocked read on the Davenport side would
// look the same - see guide section 7).
const EAST_VACATIONS_HORIZON_DAYS = 365;
async function fetchEastWeeks(fromMonday, toMonday, opts) {
  if (!efIsDateStr(fromMonday) || !efIsDateStr(toMonday)) throw new Error("east-feed: fetchEastWeeks needs YYYY-MM-DD Mondays");
  const o = Object.assign({ codes: [], vacationCodes: [], vacationsTo: null }, opts || {});
  const q = "schedule_weeks?select=week_monday,data&week_monday=gte." + fromMonday + "&week_monday=lte." + toMonday + "&order=week_monday.asc";
  const rows = await eastGetJson(q);
  const blobRows = await eastGetJson("call_schedule_data?id=eq.main&select=data");
  if (!blobRows.length || !blobRows[0] || !blobRows[0].data) throw new Error("east-feed: Davenport call_schedule_data main row missing (roster unavailable)");
  let blob = blobRows[0].data;
  if (typeof blob === "string") { try { blob = JSON.parse(blob); } catch (e) { throw new Error("east-feed: Davenport blob is not JSON"); } }
  const roster = Array.isArray(blob.surgeons) ? blob.surgeons.map(s => ({ id: s.id, name: s.name })) : [];
  // Resolve every requested code by CODE through the roster (audit RG-8, 9/23: no code is required; a
  // missing one lands in codesUnresolved - reported, never thrown).
  const upper = (list) => (Array.isArray(list) ? list : []).map(c => String(c || "").toUpperCase()).filter(Boolean);
  const wantCodes = upper(o.codes), codes = upper(o.vacationCodes);
  const idsByCode = {}, codesUnresolved = [];
  wantCodes.concat(codes).forEach(c => {
    if (idsByCode[c] || codesUnresolved.indexOf(c) >= 0) return;
    const id = eastResolveFakId(roster, c);
    if (id) idsByCode[c] = id; else codesUnresolved.push(c);
  });
  const firstCode = wantCodes[0] || codes[0] || null;
  const fakId = firstCode ? (idsByCode[firstCode] || null) : null;   // deprecated alias (see the contract above)
  const weeks = rows
    .filter(r => r && efIsDateStr(r.week_monday))
    .map(r => ({ weekMonday: r.week_monday, data: (typeof r.data === "string" ? JSON.parse(r.data) : r.data) || {} }))
    .sort((a, b) => a.weekMonday < b.weekMonday ? -1 : a.weekMonday > b.weekMonday ? 1 : 0);
  // East vacations: the vacation codes' share of the resolution above.
  const vacationIdsByCode = {}, vacationCodesUnresolved = [];
  codes.forEach(c => { if (idsByCode[c]) vacationIdsByCode[c] = idsByCode[c]; else if (vacationCodesUnresolved.indexOf(c) < 0) vacationCodesUnresolved.push(c); });
  const ids = Object.keys(vacationIdsByCode).map(c => vacationIdsByCode[c]);
  let vacations = null, vacationsError = null;
  const windowEnd = efFmt(efAddD(efParse(toMonday), 6));
  const vacationsTo = (efIsDateStr(o.vacationsTo) && o.vacationsTo >= windowEnd) ? o.vacationsTo : efFmt(efAddD(efParse(windowEnd), EAST_VACATIONS_HORIZON_DAYS));
  if (ids.length) {
    const tq = "time_off?select=person_id,kind,start_date,end_date&kind=eq.vacation&person_id=in.(" + ids.join(",") + ")&end_date=gte." + fromMonday + "&start_date=lte." + vacationsTo + "&order=start_date.asc";
    try { vacations = vacationsFromTimeOff(await eastGetJson(tq), vacationIdsByCode); }
    catch (e) { vacationsError = (e && e.message) ? e.message : String(e); }
  }
  return { weeks, roster, fakId, idsByCode, codesUnresolved, fetchedAt: new Date().toISOString(), vacations, vacationsError, vacationsTo, vacationIdsByCode, vacationCodesUnresolved, lists: eastListsFromBlob(blob) };
}

// deriveKhanBusyDays(weeks, fakId, opts)
//   weeks: [{ weekMonday, data }] (Davenport rows or east_feed cache rows)
//   -> { busy: Set<'YYYY-MM-DD'>, reasons: { date: [reason, ...] } }
// Reasons: 'service-week' | 'override' | 'night' | 'weekend' | 'holiday',
// plus 'backup-week' appended on every busy day inside an isBackup week.
//
// Rules (guide section 7):
//   dayCall === fakId              -> Mon..Sat busy ('service-week')
//   dayCallOverrides[date]===fakId -> that date busy ('override'); an override
//                                     of a service-week date to SOMEONE ELSE
//                                     removes the service-week reason for it
//   nights.mon/tue/wed/thu===fakId -> that weekday busy ('night')
//   nights.wknd === fakId          -> Fri and Sun busy ('weekend') - Saturday
//                                     day belongs to the service-week surgeon
//   holidayCoverage[d].surgeonId===fakId -> d busy ('holiday')
// Precedence on one date: holiday 24h > dayCallOverrides > dayCall. A
// holidayCoverage entry for SOMEONE ELSE on d means that surgeon holds the
// whole 07:00->07:00 day (Davenport's calendar drops the Svc/Sat/Ngt/Wknd
// entries for d; its generator reassigns the night/wknd slot), so FAK gets NO
// reason on d - not service-week, override, night or weekend. Verified on the
// live row 2026-09-07 (dayCall FAK, Labor Day held by another surgeon).
// Rows with data.isForecast === true (scripts/east-forecast.js output) are
// NOT Davenport rows and are skipped here; see forecastFromFeedRows.
// East backup weeks (isBackup): the whole Davenport group is BACKUP that week,
// so FAK's shifts there are backup call. Seed rule s1.eastBackupCountsAsBusy
// (true) says backup call still blocks Silvis primary. CHOICE: the flag is
// applied ONLY to the days FAK actually holds in that week - a backup week is
// never marked busy wholesale, because FAK is on backup only on his own
// shifts, not all seven days. With eastBackupCountsAsBusy:false those days are
// dropped from the busy set entirely (they stay visible in reasons prefixed
// 'ignored:' so a UI can still explain them).
function deriveKhanBusyDays(weeks, fakId, opts) {
  const o = Object.assign({ eastBackupCountsAsBusy: true }, opts || {});
  const busy = new Set();
  const reasons = {};
  const add = (date, why) => { (reasons[date] = reasons[date] || []).push(why); busy.add(date); };
  if (!fakId) return { busy, reasons };
  (weeks || []).forEach(w => {
    if (!w || !efIsDateStr(w.weekMonday) || efIsForecastRow(w)) return;
    const d = w.data || {};
    const days = efDayOffsets(w.weekMonday); // 0=Mon .. 6=Sun
    const nights = d.nights || {};
    const ov = d.dayCallOverrides || {};
    const hc = d.holidayCoverage || {};
    // holiday 24h held by someone else -> that whole day is theirs, not FAK's
    const heldByOther = (date) => { const c = hc[date]; return !!(c && c.surgeonId && c.surgeonId !== fakId); };
    const weekBusy = {}; // date -> [reasons] for this week only
    const push = (date, why) => {
      if (why !== "holiday" && heldByOther(date)) return;
      (weekBusy[date] = weekBusy[date] || []).push(why);
    };

    // service week Mon..Sat, honoring per-day overrides (holiday 24h beats both)
    for (let i = 0; i <= 5; i++) {
      const ds = days[i];
      const overridden = Object.prototype.hasOwnProperty.call(ov, ds) && ov[ds] != null && ov[ds] !== "";
      if (overridden) {
        if (ov[ds] === fakId) push(ds, "override");
        // an override to someone else: service-week busy does NOT apply to ds
      } else if (d.dayCall === fakId) {
        push(ds, "service-week");
      }
    }
    // weeknights
    [["mon", 0], ["tue", 1], ["wed", 2], ["thu", 3]].forEach(([k, i]) => { if (nights[k] === fakId) push(days[i], "night"); });
    // weekend = Friday night + Sunday (not Saturday day)
    if (nights.wknd === fakId) { push(days[4], "weekend"); push(days[6], "weekend"); }
    // holiday coverage (24h units) - only dates inside this week's Mon..Sun
    Object.keys(hc).forEach(ds => {
      if (hc[ds] && hc[ds].surgeonId === fakId && days.indexOf(ds) >= 0) push(ds, "holiday");
    });

    const isBackupWeek = d.isBackup === true;
    Object.keys(weekBusy).forEach(ds => {
      if (isBackupWeek) {
        weekBusy[ds].push("backup-week");
        if (!o.eastBackupCountsAsBusy) { reasons[ds] = (reasons[ds] || []).concat(weekBusy[ds].map(r => "ignored:" + r)); return; }
      }
      weekBusy[ds].forEach(r => add(ds, r));
    });
  });
  return { busy, reasons };
}

// deriveFierceWeeks(weeks, opts)
//   opts: { deriveFrom: 'YYYY-MM-DD' (Monday; weeks before it are dropped),
//           statedWeeks: { eastPrimary:[mondays], eastBackup:[mondays] },
//           listedWeeks: { eastPrimary:[mondays], eastBackup:[mondays] } | null }
//   -> [{ weekMonday, silvisRole:'primary'|'backup', source:'feed'|'list'|'stated' }]
// Precedence (Prompt 34, Faraz 11/11): a PUBLISHED week first, then the East
// lists, then Setup's stated weeks.
// Feed rows:   isBackup (Fierce East PRIMARY) -> Silvis 'backup' Mon-Sun
//              isFierceBackup (Fierce East BACKUP) -> Silvis 'primary' Mon-Sun
//              a published row always wins, flagged or not. Forecast rows
//              (data.isForecast) are not published rows and never suppress a
//              listed or a stated week.
// Listed weeks: the two lists of Mondays the Davenport app keeps behind those
//              flags (eastPrimary <- backupMondays, eastBackup <- fierceBackup),
//              for the weeks it has not published. opts.listedWeeks absent =
//              the copy the cache rows carry (eastCachedLists(weeks) - so no
//              caller passes them and none can forget them); null = none. A
//              Monday in BOTH lists reads as East primary (Silvis backup), the
//              reading of a published row carrying both flags, with a warning.
// Stated weeks (Setup, the manual override for a week the lists do not name)
//              fill only the weeks neither a published row nor a list names; a
//              listed week whose stated role differs keeps the list's role,
//              with a warning.
// deriveFierceWeeksDetail(weeks, opts) -> { weeks (the list above), warnings:
//   [{ weekMonday, why:'both-lists'|'list-vs-stated', stands, stated? }] sorted
//   by week, lists: the copy read (with its readAt) | null } - Setup > East
//   feed shows the warnings and when the lists were last read.
function deriveFierceWeeksDetail(weeks, opts) {
  const o = Object.assign({ deriveFrom: null, statedWeeks: null }, opts || {});
  const lists = o.listedWeeks === undefined ? eastCachedLists(weeks) : (o.listedWeeks && typeof o.listedWeeks === "object" ? o.listedWeeks : null);
  const out = {}, warnings = [];
  const feedMondays = new Set();
  (weeks || []).forEach(w => {
    // both spellings of a row's Monday (review A, 11/11): the lists' copy is read from either (eastCachedLists), so a
    // published week must be seen in either too - or a list would replace it
    const m = w && (w.weekMonday || w.week_monday);
    if (!efIsDateStr(m) || efIsForecastRow(w)) return;
    feedMondays.add(m);
    const d = w.data || {};
    if (d.isBackup === true) out[m] = { weekMonday: m, silvisRole: "backup", source: "feed" };
    else if (d.isFierceBackup === true) out[m] = { weekMonday: m, silvisRole: "primary", source: "feed" };
  });
  const mondaysOf = (list) => (Array.isArray(list) ? list : []).filter(efIsMonday);
  mondaysOf(lists && lists.eastPrimary).forEach(m => { if (!feedMondays.has(m)) out[m] = { weekMonday: m, silvisRole: "backup", source: "list" }; });
  mondaysOf(lists && lists.eastBackup).forEach(m => {
    if (feedMondays.has(m)) return;
    if (out[m] && out[m].source === "list") { if (!warnings.some(x => x.weekMonday === m && x.why === "both-lists")) warnings.push({ weekMonday: m, why: "both-lists", stands: "backup" }); return; }
    out[m] = { weekMonday: m, silvisRole: "primary", source: "list" };
  });
  const st = o.statedWeeks || {};
  const stated = (list, role) => (Array.isArray(list) ? list : []).forEach(m => {
    if (!efIsDateStr(m) || feedMondays.has(m)) return;
    if (out[m] && out[m].source === "list") {
      if (out[m].silvisRole !== role && !warnings.some(x => x.weekMonday === m && x.why === "list-vs-stated")) warnings.push({ weekMonday: m, why: "list-vs-stated", stands: out[m].silvisRole, stated: role });
      return;
    }
    out[m] = { weekMonday: m, silvisRole: role, source: "stated" };
  });
  stated(st.eastPrimary, "backup");
  stated(st.eastBackup, "primary");
  const from = (m) => !o.deriveFrom || m >= o.deriveFrom;
  return {
    weeks: Object.keys(out).filter(from).sort().map(m => out[m]),
    warnings: warnings.filter(x => from(x.weekMonday)).sort((a, b) => a.weekMonday < b.weekMonday ? -1 : a.weekMonday > b.weekMonday ? 1 : a.why < b.why ? -1 : a.why > b.why ? 1 : 0),
    lists: lists || null,
  };
}
function deriveFierceWeeks(weeks, opts) { return deriveFierceWeeksDetail(weeks, opts).weeks; }

// ---- the East week lists (Prompt 34, Faraz 11/11) ----
// The Davenport blob (call_schedule_data 'main', the row fetchEastWeeks already reads for the roster) holds two lists of
// Mondays, unsorted, with past weeks mixed in - the sets its generator stamps the two week flags from:
//   backupMondays -> isBackup        (Fierce East PRIMARY -> Silvis BACKUP all week)   -> eastPrimary here
//   fierceBackup  -> isFierceBackup  (Fierce East BACKUP  -> Silvis PRIMARY all week)  -> eastBackup here
// (the names of surgeonRules.<id>.eastFeed.statedWeeks). A Monday on a list with no published week is Davenport's own
// "pending" mark: its generator stamps the flag when the week is generated. Silvis reads the lists for exactly those weeks.
// Both refreshes read them (GET only, no request added), cache them in the payload of every east_feed row they write - the
// main window's and the extra leg's (data.eastLists = { eastPrimary, eastBackup, readAt, dropped }, beside data.vacations) and nothing else of that
// blob is cached; Generate, the day editor and the rules read the cache, never Davenport.

// efIsMonday(s): a real 'YYYY-MM-DD' date that is a Monday.
function efIsMonday(s) { return efIsDateStr(s) && efFmt(efParse(s)) === s && efParse(s).getDay() === 1; }

// eastListsFromBlob(blob) -> { eastPrimary: [Mondays] | null, eastBackup: [Mondays] | null,
//                              problems: [{ list, why: 'missing' | 'not-array' }], dropped: [{ list, value }] }
//   Valid Mondays only, each once, sorted. An entry that is no Monday is DROPPED and named (value: at most 24 characters of
//   text - never the raw entry; it reaches the scheduler's warning only, never the cache). A key that is absent or null is
//   'missing', one that is no array 'not-array': its list is null - UNKNOWN, never an empty list. list = the Davenport key.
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

// eastCachedLists(rows) -> { eastPrimary, eastBackup, readAt, dropped } | null
//   The copy of the lists the cache holds: the data.eastLists with the NEWEST readAt among the published rows (east_feed
//   rows or the app's { weekMonday, data }). Every row a refresh writes carries the same copy; an untrusted read writes the
//   older copy back with its own readAt, so readAt is always the time of the last TRUSTED read. A forecast row's copy and a
//   malformed one (no readAt, a list that is no array) never count. null = the cache holds no lists - unknown, never
//   "no weeks". Returns a copy (valid Mondays only, sorted).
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

// eastListsGuard(read, cached, weeks, today, now) -> { ok, problems } - the read guard of the lists leg, on the pattern of
//   eastVacationReadGuard (a wiped or half-read blob must never read as "no Fierce weeks").
//   read: eastListsFromBlob's result; cached: eastCachedLists(the cache before the refresh) | null; weeks: every published
//   week the refresh knows - the weeks it just fetched, then the cached rows (a Monday counts once, the first; forecast rows
//   never); today: the Central date; now: the refresh's own time (ISO) - see VOUCHED below; absent = every row counts.
//   NOT trusted (the caller keeps BOTH cached lists as they are and takes nothing new from this read):
//     'missing' / 'not-array'  a key did not come back as an array (or nothing was read);
//     'empty-while-cached'     a list has no valid Monday, and
//     'lost-week'              a list no longer names
//                              a cached Monday of THIS WEEK OR LATER that Davenport has not published - unless the read is
//                              CLEARLY HEALTHY: that list still holds every week Davenport has published with its flag
//                              (isBackup for backupMondays, isFierceBackup for fierceBackup), and there is at least one
//                              such week. Davenport writes a list and its week flags together, so a list that lost a
//                              published week was wiped, reset or reverted;
//     'empty-while-published'  a list has no valid Monday while a published week carries its flag - whatever the cache
//                              holds, a cache with no copy included (the 11/11 review: a wiped list read over a cold cache
//                              was taken as "0 weeks"). Davenport keeps past weeks on its lists, so an empty list beside a
//                              flagged week is a wipe or a reset. An empty list is taken only when nothing speaks against
//                              it: no cached upcoming week of it, and no published week with its flag.
//   A lost week Davenport HAS published is no loss (the published row decides); a past week neither. With no cache nothing
//   can be lost: a first read that NAMES weeks is taken as it is. A problem of the last three kinds carries weeks (the lost
//   Mondays), unmatched (the published Mondays of that flag the list lacks) and published (how many weeks carry the flag).
//   VOUCHED (review A, 11/11): "every week Davenport has published with its flag" counts only the rows this run can vouch
//   for - a week it just fetched (no fetched_at) or a cached row some refresh re-read within EAST_LISTS_VOUCH_HOURS before
//   `now`. A cached row nobody re-reads any more (older than the refresh's 12-month window, or a week Davenport no longer
//   returns) keeps whatever flag it had: counted, it would refuse every later edit of the list for months, with no way to
//   accept the read. It neither blocks nor vouches. Whether a lost week is PUBLISHED is still read from any row.
const EAST_LISTS_VOUCH_HOURS = 84;   // the server refresh re-reads both windows daily: two missed runs are tolerated (72 h sat exactly on the third run)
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

// eastListsPlan(feed, cachedRows, today, from) -> { trusted, lists, guard, dropped }
//   The lists leg of a refresh, behind the guard. feed: fetchEastWeeks' result (feed.lists, feed.weeks, feed.fetchedAt);
//   cachedRows: the cache as read just BEFORE the refresh; today: the Central date; from: the refresh window's first Monday.
//   trusted -> lists = the fresh lists from `from` on (older Mondays are published history - the rules never need them),
//              readAt = this refresh's time, dropped = how many entries were dropped;
//   else    -> lists = the newest cached copy, unchanged (its own readAt), or null when the cache holds none - then no key
//              is written (unknown stays unknown).
//   guard: the problems ([] when trusted); dropped: the dropped entries of this read (for the warning - never cached).
//   The guard's `now` is feed.fetchedAt: the fetched weeks vouch for a list, and so do the cached rows a refresh re-read
//   in the last EAST_LISTS_VOUCH_HOURS - never a row left behind by an old refresh.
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

// eastAttachLists(weeks, lists) -> new weeks array: every published week carries its own copy of the lists in
//   data.eastLists (a refresh rewrites a week's payload whole, so the copy is written with every week it writes). lists
//   null -> the rows as they are, no key. Forecast rows never carry one. Never mutates the input.
function eastAttachLists(weeks, lists) {
  const ws = weeks || [];
  if (!lists || typeof lists !== "object" || !Array.isArray(lists.eastPrimary) || !Array.isArray(lists.eastBackup)) return ws.slice();
  return ws.map(w => {
    if (!w || !efIsDateStr(w.weekMonday) || efIsForecastRow(w)) return w;
    const copy = { eastPrimary: lists.eastPrimary.slice(), eastBackup: lists.eastBackup.slice(), readAt: lists.readAt || null, dropped: typeof lists.dropped === "number" ? lists.dropped : 0 };
    return Object.assign({}, w, { data: Object.assign({}, w.data || {}, { eastLists: copy }) });
  });
}

// ---- Setup > East feed: the words for the derived weeks and the lists (Prompt 34) ----
// eastSourceLabel(source): a derived week's source as the scheduler reads it - 'published' (a Davenport week row, source
//   'feed'), 'DSG list' ('list': one of the two lists, for a week Davenport has not published), 'stated' (Setup).
function eastSourceLabel(source) { return source === "feed" ? "published" : source === "list" ? "DSG list" : source === "stated" ? "stated" : String(source || ""); }
// eastDerivedWarningText(w): the words of a deriveFierceWeeksDetail warning.
function eastDerivedWarningText(w) {
  if (!w || !w.weekMonday) return "";
  const role = (r) => r === "backup" ? "East primary (Silvis backup)" : "East backup (Silvis primary)";
  if (w.why === "both-lists") return "week of " + w.weekMonday + " is in BOTH DSG lists - read as " + role(w.stands) + ", the way a published week with both flags reads; correct the lists in the Davenport app";
  if (w.why === "list-vs-stated") return "week of " + w.weekMonday + ": the DSG list says " + role(w.stands) + ", Setup's stated week says " + role(w.stated) + " - the DSG list stands";
  return "week of " + w.weekMonday + ": " + String(w.why || "");
}
// eastListsStatus(rows) -> { state: 'none' | 'read' | 'kept', readAt, writtenAt, eastPrimary, eastBackup, dropped }
//   What the cache holds of the two lists (east_feed rows with fetched_at). 'none': no copy - unknown. 'read': the rows
//   carry lists read by the refresh that wrote them. 'kept': the newest copy was written back by a LATER refresh that did
//   not trust its own read (a row's fetched_at is more than EAST_LISTS_KEPT_LAG_MS after the copy's readAt - the weeks of
//   a refresh's own extra leg carry the copy too and are stamped seconds after the read, so the line is five minutes: an
//   untrusted re-run inside it still reads 'read', and its own toast and audit row said so). eastPrimary / eastBackup
//   count the Mondays on file; dropped = entries the last trusted read dropped.
const EAST_LISTS_KEPT_LAG_MS = 5 * 60000;
function eastListsStatus(rows) {
  const lists = eastCachedLists(rows);
  if (!lists) return { state: "none", readAt: null, writtenAt: null, eastPrimary: 0, eastBackup: 0, dropped: 0 };
  let writtenAt = null;
  (rows || []).forEach(r => {
    if (!r || !r.data || efIsForecastRow(r) || !r.data.eastLists || r.data.eastLists.readAt !== lists.readAt) return;
    const f = r.fetched_at || r.fetchedAt || null;
    if (typeof f === "string" && !isNaN(Date.parse(f)) && (!writtenAt || Date.parse(f) > Date.parse(writtenAt))) writtenAt = f;
  });
  const lag = writtenAt ? Date.parse(writtenAt) - Date.parse(lists.readAt) : NaN;
  return { state: lag > EAST_LISTS_KEPT_LAG_MS ? "kept" : "read", readAt: lists.readAt, writtenAt: writtenAt, eastPrimary: lists.eastPrimary.length, eastBackup: lists.eastBackup.length, dropped: lists.dropped };
}
// eastListsStatusText(status, fmtTs): the Setup line for eastListsStatus() - when the lists were last read, how many weeks
//   they hold, and whether the newest refresh kept them instead of trusting its own read. fmtTs: the time's words.
function eastListsStatusText(st, fmtTs) {
  const ts = typeof fmtTs === "function" ? fmtTs : (x) => String(x);
  if (!st || st.state === "none") return "DSG lists: none in the cache - Refresh from Davenport reads them. Until then only published and stated weeks derive.";
  return "DSG lists last read " + ts(st.readAt) + ": " + st.eastPrimary + " East-primary + " + st.eastBackup + " East-backup week(s) on file"
    + (st.state === "kept" ? " - KEPT: the refresh of " + ts(st.writtenAt) + " did not trust its read (see the refresh line above)" : "")
    + (st.dropped ? " - " + (st.dropped === 1 ? "1 entry that is not a Monday was dropped" : st.dropped + " entries that are not Mondays were dropped") : "") + ".";
}
// The legend over the derived weeks in Setup > East feed (the three sources, in the order they decide).
const EAST_DERIVED_LEGEND = "A published Davenport week decides first; for a week Davenport has not published, the two week lists of the Davenport (DSG) app; then the stated weeks in Setup > Rules, for a week the lists do not name.";

// coverageOf(weeks) -> { from: firstMonday, to: lastSunday, mondays: [the published Mondays, sorted, once each] } | null
// PUBLISHED coverage only: forecast rows do not count as East coverage. A9 (Astra's 12/15 review; Faraz's go 12/16): a week
// is published only when its own Monday is in `mondays` - from..to are the bounds, for display, never evidence that a week
// between them was published. A week Davenport has not published between two it has (a gap) reads as NOT published: the
// forecast and the week lists apply there, and no refresh deletes its forecast. Every reader of the coverage takes the
// set when it is there (rules.js rdInPublishedCoverage, forecastOutsideCoverage below, helpers.js planHolidays, the
// generator's East snapshot, the page's day summary and East card) and the bounds only from an older caller without it.
// Mirrored function for function in edge-functions/east-feed-refresh (the @eastRefresh block).
function coverageOf(weeks) {
  const ms = (weeks || []).filter(w => w && efIsDateStr(w.weekMonday) && !efIsForecastRow(w)).map(w => w.weekMonday).sort();
  if (!ms.length) return null;
  return { from: ms[0], to: efFmt(efAddD(efParse(ms[ms.length - 1]), 6)), mondays: ms.filter((m, i) => i === 0 || m !== ms[i - 1]) };
}
// coverageGaps(coverage) -> the Mondays between the first and the last published Monday that are not published (A9:
// Davenport skipped them), sorted; [] without a coverage or a set. Display and the audit detail only.
function coverageGaps(coverage) {
  if (!coverage || !Array.isArray(coverage.mondays) || !efIsDateStr(coverage.from)) return [];
  const set = new Set(coverage.mondays), out = [], last = coverage.mondays[coverage.mondays.length - 1];
  if (!efIsDateStr(last) || efMonday(coverage.from) !== coverage.from) return [];
  for (let d = coverage.from, k = 0; d < last && k < 520; d = efFmt(efAddD(efParse(d), 7)), k++) if (!set.has(d)) out.push(d);
  return out;
}
// coverageHasDay(coverage, day) -> is the day inside a PUBLISHED week? The set when the coverage carries one (A9), the
// bounds otherwise; false without a coverage or for a malformed day.
function coverageHasDay(coverage, day) {
  if (!coverage || !efIsDateStr(day)) return false;
  if (Array.isArray(coverage.mondays)) return coverage.mondays.indexOf(efMonday(day)) >= 0;
  return efIsDateStr(coverage.from) && efIsDateStr(coverage.to) && day >= coverage.from && day <= coverage.to;
}

// ---- Prompt 31 Part B item 7 (10/13): the refresh windows ----
// eastRefreshWindows(today) -> { main:{ from, to }, extra:{ from, to } } | null
//   today: 'YYYY-MM-DD' in Central time (the app passes todayCentral(); Part A's server refresh must pass its Central
//   date and mirror this function, EAST_AHEAD_DAYS and eastExtraWeeks - one window in both refreshes).
//   main  = the window the refresh has always read WITH the vacations: Monday of (today - 28) .. that Monday + 210 days.
//           Unchanged on purpose - the time_off read, the review-reset floor and the forecast prune stay where they were.
//   extra = the weeks-only read for the call-totals card ("My call - Silvis + Davenport"): Monday of the same date one
//           year back (Feb 29 -> Feb 28) .. Monday of today + EAST_AHEAD_DAYS, far enough to reach Davenport's last
//           published week. What the extra read returns is filtered by eastExtraWeeks before anything is cached.
//   A malformed or impossible date -> null.
const EAST_AHEAD_DAYS = 1095;
function efMonday(s) { const d = efParse(s); return efFmt(efAddD(d, -((d.getDay() + 6) % 7))); }
function eastRefreshWindows(today) {
  if (!efIsDateStr(today) || efFmt(efParse(today)) !== today) return null;
  const mainFrom = efMonday(efFmt(efAddD(efParse(today), -28)));
  const mainTo = efFmt(efAddD(efParse(mainFrom), 210));
  const y = Number(today.slice(0, 4)) - 1, m = Number(today.slice(5, 7)), d = Number(today.slice(8, 10));
  const back = y + "-" + efPad2(m) + "-" + efPad2(Math.min(d, new Date(y, m, 0).getDate()));
  return { main: { from: mainFrom, to: mainTo }, extra: { from: efMonday(back), to: efMonday(efFmt(efAddD(efParse(today), EAST_AHEAD_DAYS))) } };
}

// eastExtraWeeks(mainWeeks, extraWeeks, win) -> { weeks, past, ahead, skipped }
//   What the refresh's EXTRA leg caches from the weeks its extra read returned (win = eastRefreshWindows(...)):
//   - past:  Mondays in [win.extra.from, win.main.from) - the 12 months back. A gap there is harmless: no day before
//            today is ever generated.
//   - ahead: Mondays after win.main.to ONLY while contiguous with the last week the MAIN read returned (each one 7 days
//            after the previous; the first missing Monday ends it; no main week -> nothing ahead). Critic 10/13 item 9:
//            the rules' published coverage is coverageOf(every cached row) - one first..last range with no gap check -
//            so a week past a gap would stretch it over unpublished weeks, where Khan reads as known clear and the
//            forecast is ignored. skipped = the weeks after the main window dropped by this rule.
//   Never a week the main read returned (that leg wrote it, with its vacations), a week inside the main window (the
//   main leg's business), a week outside the extra window, a forecast row or a malformed one; a duplicate Monday counts
//   once (the first). weeks = past then ahead, sorted, the input objects as they are (no vacations key added - the
//   caller runs keepCachedVacations). Never mutates its inputs; no windows -> nothing.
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

// ---- forecast rows (scripts/east-forecast.js --sql -> public.east_forecast) ----
// A forecast row is { week_monday | weekMonday, data:{ isForecast:true, runs,
// generatedAt, fakBusyProbabilityByDay:{date:p}, fierceWeekProbability } }.
// It lives in its own table (east_forecast), but every deriver above ALSO
// refuses it by the isForecast marker, so a forecast row that ends up in the
// east_feed cache can never read as "published" (Khan free, Fierce stated
// week suppressed, coverage claimed). Forecast data is consumed only here.
function efIsForecastRow(w) { return !!(w && w.data && w.data.isForecast === true); }

// forecastFromFeedRows(rows) -> { 'YYYY-MM-DD': probability }
//   rows: east_forecast rows or a mixed cache; non-forecast rows are ignored.
//   Feed the result to forecastToBusy(forecast, threshold).
function forecastFromFeedRows(rows) {
  const out = {};
  (rows || []).forEach(r => {
    if (!efIsForecastRow(r)) return;
    const m = r.weekMonday || r.week_monday;
    if (!efIsDateStr(m)) return;
    const byDay = r.data.fakBusyProbabilityByDay || {};
    const days = efDayOffsets(m);
    Object.keys(byDay).forEach(ds => {
      const p = Number(byDay[ds]);
      if (days.indexOf(ds) >= 0 && !Number.isNaN(p)) out[ds] = p;
    });
  });
  return out;
}

// forecastOutsideCoverage(forecast, coverage) -> { 'YYYY-MM-DD': probability }
//   Prompt 12 C (9/22): published rows win. Keeps only the forecast days OUTSIDE
//   the published coverage { from, to } (inclusive), drops malformed keys / NaN
//   probabilities, never mutates the input. rules.js ignores the forecast
//   inside ctx.eastCoverage anyway; pruning here keeps every consumer of
//   ctxInputs.eastForecast (badges, coverage strip, day editor, preview
//   script) consistent with the engine. coverage null -> the validated map.
//   A9 (12/16): "inside" is coverageHasDay - a day of a published week; a forecast day in a week Davenport skipped
//   between two published ones stays (the bounds alone would have dropped it).
function forecastOutsideCoverage(forecast, coverage) {
  const out = {};
  Object.keys(forecast || {}).forEach(ds => {
    if (!efIsDateStr(ds)) return;
    const p = Number(forecast[ds]);
    if (Number.isNaN(p)) return;
    if (coverageHasDay(coverage, ds)) return;
    out[ds] = p;
  });
  return out;
}

// overridesByPerson(overrideRows) -> { [person_id]: { 'YYYY-MM-DD': true|false } }
//   Silvis east_overrides rows grouped per person for rules.buildContext
//   input.eastOverrides (Prompt 12 C: published > override > forecast - a
//   busy:false override clears a forecast-busy day too, which applyOverrides on
//   the busy set alone cannot). Rows with a malformed day, no person_id or a
//   non-boolean busy are dropped. The last row for a (person, day) wins.
function overridesByPerson(overrideRows) {
  const out = {};
  (overrideRows || []).forEach(r => {
    if (!r || typeof r.person_id !== "string" || !r.person_id || typeof r.busy !== "boolean") return;
    const day = String(r.day || "").slice(0, 10);
    if (!efIsDateStr(day)) return;
    (out[r.person_id] = out[r.person_id] || {})[day] = r.busy;
  });
  return out;
}

// applyOverrides(busySet, overrideRows, personId) -> new Set
//   overrideRows: Silvis east_overrides rows [{ day, person_id, busy }]
//   busy:true adds the day, busy:false removes it. Applied LAST by callers.
//   Kept for older callers; the app and the preview script now ALSO pass the
//   rows as input.eastOverrides (overridesByPerson) so the forecast side of a
//   busy:false override is honoured by rules.js.
function applyOverrides(busySet, overrideRows, personId) {
  const out = new Set(busySet || []);
  (overrideRows || []).forEach(r => {
    if (!r || r.person_id !== personId || !efIsDateStr(r.day)) return;
    if (r.busy === true) out.add(r.day); else if (r.busy === false) out.delete(r.day);
  });
  return out;
}

// forecastToBusy(forecast, threshold) -> Set of dates with prob >= threshold
//   forecast: { 'YYYY-MM-DD': probability }
function forecastToBusy(forecast, threshold) {
  const t = typeof threshold === "number" ? threshold : 0.5;
  const out = new Set();
  Object.keys(forecast || {}).forEach(ds => {
    const p = Number(forecast[ds]);
    if (efIsDateStr(ds) && !Number.isNaN(p) && p >= t) out.add(ds);
  });
  return out;
}

// toEastFeedRows(weeks) -> [{ week_monday, data }] for the Silvis east_feed cache
// Forecast rows are dropped: east_feed holds published Davenport rows only.
function toEastFeedRows(weeks) {
  return (weeks || [])
    .filter(w => w && efIsDateStr(w.weekMonday) && !efIsForecastRow(w))
    .map(w => ({ week_monday: w.weekMonday, data: w.data || {} }));
}

// ---- East vacations (Prompt 15 part 1a, 9/23) ----
// Davenport keeps vacations in its own time_off table (id, person_id, kind,
// start_date, end_date; inclusive dates; kind 'vacation' | 'nocall'). Verified
// through the same feed path as schedule_weeks (probed 2026-09-22). The Silvis cache is per week, so a
// person's ranges are written into the payload of every cached week they
// touch (whole, not clipped) as data.vacations: [{ code, start, end }] and a
// refresh replaces them cleanly. Ranges that touch NO cached week - Davenport
// publishes a few months ahead, vacations reach further - ride on the latest
// cached week before them (or the first week when none precedes), so nothing
// inside the fetched window is lost; the next refresh, once those weeks are
// published, moves them to their own rows. eastVacations(rows, code) merges the
// per-week copies back into one sorted list for the app and rules.js. The
// ranges are dates only, never a note or reason (east_feed is anon-readable).

function efValidRange(r) { return !!(r && efIsDateStr(r.start) && efIsDateStr(r.end) && r.start <= r.end); }

// eastMergeRanges(ranges) -> [{ start, end }] sorted, overlapping AND adjacent
// (end + 1 day == next start) ranges merged, malformed / inverted ones dropped.
// Never mutates the input.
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

// vacationsFromTimeOff(rows, idByCode) -> { CODE: [{ start, end }] }
//   rows: Davenport time_off rows; idByCode: { CODE: davenportId } (resolved
//   through the Davenport roster blob by fetchEastWeeks). Keeps kind
//   'vacation' rows of the resolved ids only, merged per code. Every requested
//   code gets a list (empty = known-empty; a missing code is "not asked").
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

// attachVacationsToWeeks(weeks, vacationsByCode) -> new weeks array
//   Writes data.vacations: [{ code, start, end }] (sorted by code, start) into
//   every published week: the ranges touching its Mon..Sun, plus - for a range
//   touching no cached week - the latest cached week before it (or the first).
//   vacationsByCode null (the time_off read failed) -> rows returned as they
//   are, no key written (the caller then runs keepCachedVacations). Forecast
//   rows never carry vacations. Never mutates the input.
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

// keepCachedVacations(weeks, prevRows) -> new weeks array
//   The failure path: a freshly fetched week whose payload has NO vacations key
//   (the time_off read failed, or nobody was asked) inherits the list its
//   cached east_feed row (prevRows: [{ week_monday | weekMonday, data }])
//   already carries, so the upsert never wipes known vacations. A fetched list,
//   even an empty one, is never overwritten. Never mutates the input.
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

// planVacationCache(cachedRows, fetchedWeeks, vacationsByCode, opts)
//   -> { weeks, rewritten, carriers }
//   The refresh's write plan (review E1 finding 1, 9/23). The per-week split
//   and the ride-on host rule of attachVacationsToWeeks run over the WHOLE
//   cache - the cached published east_feed rows (cachedRows: [{ week_monday |
//   weekMonday, data, fetched_at? }]) plus the freshly fetched weeks, the
//   fetched payload winning per Monday - not over the refresh window alone.
//   Otherwise a range riding on the newest cached week (Davenport publishes a
//   few months ahead; vacations reach further) would go stale as soon as that
//   host left the 28-day window: cancelled or shortened in Davenport, still in
//   the cache, still a Silvis vacation (part 2's conservative default).
//   weeks:     every fetched week with its vacations attached (upserted with
//              the new fetched_at, as before).
//   rewritten: every cached published row OUTSIDE the fetched set whose list
//              changed - a ride-on range re-hosted on a now-published week, or
//              cancelled - with its own week payload, the new list and its
//              cached fetchedAt (its week data was not re-fetched). Ranges the
//              read could not see (end < opts.from, the time_off window's
//              start) are kept as they were, so old rows neither churn nor lose
//              past ranges; a row without the key whose list is empty is not
//              rewritten (absent == known-empty). Forecast rows are never
//              carriers and never rewritten.
//   carriers:  how many published rows could host a range (0 = nothing to
//              cache the vacations on).
//   vacationsByCode null (the time_off read failed) -> the fetched weeks as
//   they are, nothing rewritten (the caller runs keepCachedVacations). Never
//   mutates its inputs. The 0-weeks-fetched refresh still rewrites the host.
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

// eastVacations(rows, code) -> [{ start, end }] merged and sorted across every
//   cached week (east_feed rows or fetched weeks) for one roster code
//   (case-insensitive). Rows without the key (never refreshed since Prompt 15)
//   and forecast rows contribute nothing. This is the one read path for the
//   app and rules.js (ctx.eastVacations, Prompt 15 part 2).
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

// eastVacationReadGuard(feed, cachedRows, codes, from) -> { ok, problems } - Prompt 31 Part A (critic A7, the silent-empty
//   guard). The vacation leg of a refresh is trusted only when: the time_off read did not fail ('read-failed'); every code
//   resolved in the Davenport roster ('unresolved'); a list came back for every code ('missing'); and no code answered 0
//   ranges while the cache holds ranges of it inside the read's window [from, feed.vacationsTo] ('empty-while-cached' - a
//   blocked read answers 200 + [], and the review reset after it would delete every review as 'removed'). A cached range
//   outside that window does not count (the read could not see it). No codes -> ok. Untrusted: the caller keeps every
//   week's cached list (keepCachedVacations), resets no review and records the run as not ok. The in-app refresh's copy;
//   the server refresh (edge-functions/east-feed-refresh) carries the same function in its @eastRefresh block, pinned
//   behaviour-equal by test/edge-functions.test.js. eastGuardText(problem) -> its words (<= 200 characters).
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

if (typeof module !== "undefined") {
  module.exports = {
    EAST_PROJECT, eastGetJson, eastResolveFakId, fetchEastWeeks,
    deriveKhanBusyDays, deriveFierceWeeks, coverageOf, coverageGaps, coverageHasDay, applyOverrides,
    forecastToBusy, toEastFeedRows, efIsForecastRow, forecastFromFeedRows,
    forecastOutsideCoverage, overridesByPerson,
    eastMergeRanges, vacationsFromTimeOff, attachVacationsToWeeks, keepCachedVacations, planVacationCache, eastVacations,
    EAST_VACATIONS_HORIZON_DAYS, efFmt, efParse, efAddD, efDayOffsets,
    EAST_AHEAD_DAYS, efMonday, eastRefreshWindows, eastExtraWeeks,
    eastVacationReadGuard, eastGuardText,
    deriveFierceWeeksDetail, efIsMonday, eastListsFromBlob, eastCachedLists, eastListsGuard, eastListsGuardText, eastListsPlan, eastAttachLists,
    eastSourceLabel, eastDerivedWarningText, eastListsStatus, eastListsStatusText, EAST_DERIVED_LEGEND,
  };
}
