// call-totals.js - "My call - Silvis + Davenport" (Prompt 31 Part B, Faraz 10/9): the counter behind the call-totals
// card of the signed-in East-code surgeon (Khan today), in Mine. Classic browser script, loaded LAST in
// index-source.html's ?v= loader list - after helpers.js, which provides fmt / parse / addD (byte-identical to the
// Davenport app's), and after east-feed.js. It declares none of them: a second declaration in the page's one global
// scope is a SyntaxError and this module would never load (test/call-totals.test.js T1 and data-layer P31B pin it).
// Node: load it in ONE vm context after helpers.js, as test/call-totals.test.js does; require() alone returns the
// functions, but their fmt / parse / addD are then undefined.
//
// PORTED VERBATIM from the Davenport app (github.com/fkhan628/Call-Schedule-App) at commit 686ffe9
// (2026-12-05 06:47 -0600, "helpers.js: the functions the Silvis app ports are ASCII (comments only)" - the counting
// itself is the Davenport app's PR #113, merged 2026-12-04: its card counts by shift, as its Stats > Billing does), read
// with `git show 686ffe9:<path>` in the davenport-ref clone:
//   helpers.js:177-179 weekBillingUnits, helpers.js:185-275 weekBillingDetail, helpers.js:475-490 callTotalPeriods,
//   helpers.js:511-562 callTotalsFor, helpers.js:593-600 handoffOn, helpers.js:622-645 weekHolders,
//   config.js:478 NIGHT_KEYS.
// The Davenport PARITY CONTRACT (its helpers.js:454-467) asks for exactly this module. The NIGHT_KEYS line and the six
// bodies between the verbatim markers are byte-identical to the 686ffe9 blobs: test/call-totals.test.js pins their
// sha256 (T2), runs the Davenport session's own fixture (test/fixtures/call-totals-card-synthetic-2026-10-14.json,
// copied byte for byte - T3) and, beside a davenport-ref clone, runs the Davenport app's own counter at 686ffe9 on the
// same inputs (T9). NEVER edit them here: a change is made in the Davenport app first and re-ported, with this header's
// commit and the test's digests updated together - one counting definition for both cards (Prompt 31 item 11).
// (The first port, of commit eff3b81 on 2026-10-11, counted Davenport by date with weekBillingCredits; this re-port of
// 2026-12-05 follows the Davenport card to its Stats > Billing units.)
// Units are the Davenport app's Stats > Billing units (weekBillingUnits, by shift): 12 hours of call = 1, each shift
// counted on the date it starts - a service day (7a-5p) or a weeknight (5p-7a) 1, the service Saturday (Sat 7a-Sun 7a)
// 2, the weekend's Friday night 1 and its Sunday (Sun 7a-Mon 7a) 2, a date covered for a holiday or a swap 2 to the
// coverer in place of the shifts that start that date, a Sunday handed off part-way split by the hours; a backup week
// counts through the same function, as backup roles. Silvis: one 07:00-07:00 day = 1. The weighted total's 0.5 for every
// backup role is the counter's own (Faraz 10/9), never Setup's shift weights - the two cards must agree. `today` is
// passed in: the card hands it the DEVICE date (the parity contract's decision of 2026-10-11), never the Central date.
// The Davenport doc comments above each function are not copied (they are not ASCII); the bodies are (the Davenport
// app's Y11 keeps the six bodies ASCII for this port).
// Below the verbatim block: the Silvis adapter (step B2) - Silvis's own code, which shapes the app's published data
// (the east_feed cache, the resolved Davenport id of the roster code, the schedule map) into the counter's input and
// its output into the card's text (callTotalsCardFor, the card's one call; crash-safe). It counts nothing itself - with
// ONE exception, a Silvis rule the Davenport counter does not know (Prompt 43, Faraz 12/3, "half each"): a Silvis day with
// a DAY COVER is half a primary day for its primary and half for its cover. The counter gives the day's primary 1 and its
// cover nothing, so the adapter corrects the Silvis primary count afterwards (callTotalsDayCoverHalves /
// callTotalsApplyHalves below) and the card says so in a note. The verbatim block is not edited. Until the Davenport app's
// own counter learns the day cover (changed there first, then re-ported here), ITS card counts such a day whole for the
// primary and not at all for the cover - the two cards differ by half a day per split day, and the note says which is which.

// ---- verbatim (686ffe9) ----
const NIGHT_KEYS = ["mon","tue","wed","thu"];

function weekBillingUnits(mondayStr, wk) {
  return weekBillingDetail(mondayStr, wk).units;
}

function weekBillingDetail(mondayStr, wk) {
  const units = [], facts = [];
  if (!wk) return { units, facts };
  // (a backup week under a key that is not a string bills nothing, as weekBillingUnits always gave it; any other such key
  // fails as it always did - the card's keys are strings)
  if (wk.isBackup && typeof mondayStr !== "string") return { units, facts };
  const mon = parse(mondayStr);
  const dates = [0, 1, 2, 3, 4, 5, 6].map(i => fmt(addD(mon, i)));
  const entries = (o) => (o && typeof o === "object" ? Object.entries(o) : []);
  const hc = wk.holidayCoverage || {};
  const ovr = wk.dayCallOverrides || {};
  // a record dated outside the week is listed with the week's months too, and named with the week (by its key, when the key
  // reads as no date at all)
  const inWeek = { week: dates[0], weekEnd: dates[6], key: mondayStr };
  const handoffRec = (h) => { const r = typeof h === "object" ? h : {}; return { to: typeof r.to === "string" && r.to ? r.to : null, from: typeof r.from === "string" && r.from ? r.from : null, at: typeof r.at === "string" ? r.at : null }; };
  // A week stored under a day that is not a Monday counts as a week that starts on that day (weekHolders reads it so);
  // a key that is not a date counts from the day the Date reading of it gives, if any (2026-13-40: Tue 2/9/2027)
  if (dates[0] !== mondayStr || mon.getDay() !== 1) facts.push({ kind: "notMonday", ds: String(mondayStr), start: dates[0], end: dates[6] });
  // What a week stores for a date outside it - a coverage entry (the calendar draws it on its date), an override, a
  // handoff - no week counts, backup week or not
  entries(hc).forEach(([ds, cov]) => { if (cov && !dates.includes(ds)) facts.push({ kind: "coverOutside", ds, sid: cov.surgeonId || null, label: cov.name || "", ...inWeek }); });
  entries(ovr).forEach(([ds, sid]) => { if (sid && !dates.includes(ds)) facts.push({ kind: "overrideOutside", ds, sid, ...inWeek }); });
  entries(wk.handoffs).forEach(([ds, h]) => { if (h && !dates.includes(ds)) facts.push({ kind: "handoffUnused", ds, why: "outside", ...handoffRec(h), holders: [], ...inWeek }); });
  if (wk.isBackup) {
    // A backup week bills nothing - a holiday or swap in it included. What it stores is listed all the same (owner,
    // 2026-12-04: nothing silent): its coverage entries, every handoff, an override on its Sunday
    dates.forEach(ds => {
      const cov = hc[ds];
      if (cov && cov.surgeonId) facts.push({ kind: "backupCover", ds, sid: cov.surgeonId, label: cov.name || "" });
      else if (cov) facts.push({ kind: "coverNobody", ds, label: cov.name || "", holders: [], backup: true });
    });
    entries(wk.handoffs).forEach(([ds, h]) => { if (h && dates.includes(ds)) facts.push({ kind: "handoffUnused", ds, why: "backup", ...handoffRec(h), holders: [] }); });
    entries(ovr).forEach(([ds, sid]) => { if (sid && ds === dates[6]) facts.push({ kind: "overrideSunday", ds, sid, holders: [], backup: true }); });
    return { units, facts };
  }
  const billed = {}; // the coverage Billing counts, by date: an entry inside the week that names a coverer, of any type
  dates.forEach(ds => { const cov = hc[ds]; if (cov && cov.surgeonId) billed[ds] = cov; });
  // The calendar reads no handoff on a date with a coverage entry of any kind (it shows the entry there), so neither
  // does Billing: weekHolders gets only the others - an entry dropped for naming nobody would otherwise let it read
  // that record. Copied as data (Object.fromEntries and a spread, never a "__proto__" setter): a stored "__proto__"
  // key stays a plain key, as the calendar reads it.
  const hos = wk.handoffs && typeof wk.handoffs === "object" ? Object.fromEntries(Object.entries(wk.handoffs).filter(([ds]) => !hc[ds])) : wk.handoffs;
  const add = (ds, sid, kind, n) => { if (sid && n > 0) units.push({ ds, sid, kind, n }); };
  let split = null; // the Sunday handoff Billing splits
  weekHolders(mondayStr, { ...wk, holidayCoverage: billed, handoffs: hos }).days.forEach(day => {
    if (day.cover) { add(day.ds, day.cover.sid, "hol", 2); return; }
    add(day.ds, day.svc, "dc", 1);
    add(day.ds, day.sat, "dc", 2);
    // A week with no service surgeon: an override still holds the service shift that starts its date
    if (!wk.dayCall && day.i <= 5) add(day.ds, ovr[day.ds], "dc", day.i === 5 ? 2 : 1);
    add(day.ds, day.night, "nights", 1);
    add(day.ds, day.wkndFri, "wknd", 1);
    // The weekend's Sunday: 2 - or, handed off as the calendar shows it (a whole hour 8a-11p, to someone, and no
    // coverage entry of any kind on the date), split: the weekend surgeon's share is (hour - 7) of the 24 hours,
    // to the nearest unit, a half up; "to" has the rest. Anything else is not split.
    const h = day.wkndSun && !hc[day.ds] ? day.handoff : null;
    const ho = h && h.to && h.hour >= 8 && h.hour <= 23 ? h : null;
    const first = ho ? Math.floor((ho.hour - 7 + 6) / 12) : 2;
    add(day.ds, day.wkndSun, "wknd", first);
    if (ho) { add(day.ds, ho.to, "wknd", 2 - first); split = { kind: "handoff", ds: day.ds, from: day.wkndSun, to: ho.to, hour: ho.hour, units: [first, 2 - first] }; }
  });
  if (split) facts.push(split);
  // Who a date's units go to, with how many: [{ sid, n }] in the order they are counted (the notes name them)
  const holdersOn = (ds) => { const by = new Map(); units.filter(u => u.ds === ds).forEach(u => by.set(u.sid, (by.get(u.sid) || 0) + u.n)); return [...by].map(([sid, n]) => ({ sid, n })); };
  // A coverage entry naming nobody is not counted: the date's own shifts are
  dates.forEach(ds => { const cov = hc[ds]; if (cov && !cov.surgeonId) facts.push({ kind: "coverNobody", ds, label: cov.name || "", holders: holdersOn(ds) }); });
  // A date whose coverage entry names no surgeon: the calendar shows the entry there ("?" in the month grid, "Unassigned" on
  // the day sheet), not who holds the date's shifts - so its holders are named to each of them alone (coverNobody), and a
  // note about that date shown to anyone else leaves them out (unnamed)
  const unnamed = (ds) => !!hc[ds] && !hc[ds].surgeonId;
  // Every other handoff the week stores for one of its dates is not split - and why: the first reason that holds
  const wknd = (wk.nights || {}).wknd || null;
  entries(wk.handoffs).forEach(([ds, h]) => {
    if (!h || !dates.includes(ds) || (split && split.ds === ds)) return;
    const r = handoffRec(h);
    const why = ds !== dates[6] ? "notSunday" : hc[ds] ? "covered" : !wknd ? "noWeekend"
      : !r.to ? "noOne" : r.to === wknd ? "toSelf" : r.from && r.from !== wknd ? "fromOther" : "time";
    facts.push({ kind: "handoffUnused", ds, why, ...r, holder: wknd, holders: ds === dates[6] ? holdersOn(ds) : [], last: dates[6], unnamed: unnamed(ds) });
  });
  // An override inside the week that is not counted: on the Sunday (the rule has no service shift there), or on a date a
  // coverage entry takes (the coverage replaces the shifts that start that date)
  entries(ovr).forEach(([ds, sid]) => {
    if (!sid || !dates.includes(ds)) return;
    if (ds === dates[6]) facts.push({ kind: "overrideSunday", ds, sid, holders: holdersOn(ds), unnamed: unnamed(ds) });
    else if (billed[ds]) facts.push({ kind: "overrideCovered", ds, sid, holders: holdersOn(ds) });
  });
  if (!wk.dayCall) facts.push({ kind: "noService", ds: dates[0], end: dates[6], counted: units.filter(u => u.kind === "dc").map(u => ({ ds: u.ds, sid: u.sid, n: u.n })) });
  const total = units.reduce((a, u) => a + u.n, 0);
  if (total !== 14) facts.push({ kind: "notFourteen", ds: dates[0], end: dates[6], total });
  return { units, facts };
}

function callTotalPeriods(today) {
  if (typeof today !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(today) || fmt(parse(today)) !== today) return null;
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), d = Number(today.slice(8, 10));
  const p2 = (n) => String(n).padStart(2, "0");
  const lastDay = (yy, mm) => new Date(yy, mm, 0).getDate(); // mm is 1-based: day 0 of the next month
  const months = [];
  for (let mm = 1; mm <= 12; mm++) months.push({ month: `${y}-${p2(mm)}`, from: `${y}-${p2(mm)}-01`, to: `${y}-${p2(mm)}-${p2(lastDay(y, mm))}` });
  const back = `${y - 1}-${p2(m)}-${p2(Math.min(d, lastDay(y - 1, m)))}`;
  return {
    month: { from: months[m - 1].from, to: months[m - 1].to },
    ytd: { from: `${y}-01-01`, to: today },
    year: { from: `${y}-01-01`, to: `${y}-12-31` },
    rolling12: { from: fmt(addD(parse(back), 1)), to: today },
    months,
  };
}

function callTotalsFor(input) {
  const inp = input || {};
  const want = String(inp.code || "").trim().toUpperCase();
  if (!want) return { ok: false, error: "no roster code to count" };
  const periods = callTotalPeriods(inp.today);
  if (!periods) return { ok: false, error: `not a date: ${JSON.stringify(inp.today)}` };
  const who = (inp.roster || []).find(s => s && String(s.name || "").toUpperCase() === want);
  if (!who || !who.id) return { ok: false, error: `no roster entry for code ${want}` };
  const isDay = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && fmt(parse(s)) === s;
  const items = []; // every dated unit of this person: { ds, kind, n }
  let dsgFrom = null, dsgTo = null, silvisFrom = null, silvisTo = null;
  Object.keys(inp.weeks || {}).sort().forEach(mStr => {
    const wk = inp.weeks[mStr];
    if (!wk || typeof wk !== "object" || !isDay(mStr)) return;
    if (!dsgFrom) dsgFrom = mStr;
    dsgTo = fmt(addD(parse(mStr), 6));
    const backup = !!wk.isBackup;
    // (a spread, not Object.assign: a "__proto__" key stored in the week stays a plain key, as Billing and the calendar read it)
    weekBillingUnits(mStr, backup ? { ...wk, isBackup: false } : wk).forEach(c => {
      if (c.sid === who.id) items.push({ ds: c.ds, kind: backup ? c.kind + "B" : c.kind, n: c.n });
    });
  });
  const seenP = {}, seenB = {};
  (inp.silvisRows || []).forEach(r => {
    if (!r || !isDay(r.day)) return;
    if (!silvisFrom || r.day < silvisFrom) silvisFrom = r.day;
    if (!silvisTo || r.day > silvisTo) silvisTo = r.day;
    if (!seenP[r.day] && String(r.primary_code || "").toUpperCase() === want) { seenP[r.day] = true; items.push({ ds: r.day, kind: "silvisP", n: 1 }); }
    if (!seenB[r.day] && String(r.backup_code || "").toUpperCase() === want) { seenB[r.day] = true; items.push({ ds: r.day, kind: "silvisB", n: 1 }); }
  });
  const KINDS = ["dc", "nights", "wknd", "hol", "dcB", "nightsB", "wkndB", "holB", "silvisP", "silvisB"];
  const tally = (from, to) => {
    const zero = () => { const o = {}; KINDS.forEach(k => { o[k] = 0; }); return o; };
    const worked = zero(), scheduled = zero();
    items.forEach(it => { if (it.ds >= from && it.ds <= to) (it.ds <= inp.today ? worked : scheduled)[it.kind] += it.n; });
    const sums = (o) => {
      o.dsg = o.dc + o.nights + o.wknd + o.hol;
      o.dsgB = o.dcB + o.nightsB + o.wkndB + o.holB;
      o.total = o.dsg + o.dsgB + o.silvisP + o.silvisB;
      o.weighted = o.dsg + o.silvisP + (o.dsgB + o.silvisB) / 2;
      return o;
    };
    return { from, to, worked: sums(worked), scheduled: sums(scheduled) };
  };
  const P = periods;
  return {
    ok: true, code: want, sid: who.id, today: inp.today,
    range: { dsgFrom, dsgTo, silvisFrom, silvisTo },
    periods: { month: tally(P.month.from, P.month.to), ytd: tally(P.ytd.from, P.ytd.to), year: tally(P.year.from, P.year.to), rolling12: tally(P.rolling12.from, P.rolling12.to) },
    months: P.months.map(p => Object.assign({ month: p.month }, tally(p.from, p.to))),
  };
}

function handoffOn(wk, ds) {
  const all = wk && wk.handoffs && typeof wk.handoffs === "object" ? wk.handoffs : null;
  const h = all ? all[ds] : null;
  if (!h || typeof h !== "object" || typeof h.to !== "string" || !h.to) return null;
  const m = /^(\d{2}):00$/.exec(String(h.at || ""));
  const hour = m ? Number(m[1]) : NaN;
  return hour >= 8 && hour <= 23 ? { to: h.to, from: typeof h.from === "string" && h.from ? h.from : null, at: m[1] + ":00", hour } : null;
}

function weekHolders(mondayStr, wk) {
  const w = wk || {};
  const hc = w.holidayCoverage || {};
  const ovr = w.dayCallOverrides || {};
  const n = w.nights || {};
  const mon = parse(mondayStr);
  const covers = Object.entries(hc).filter(([, c]) => !!c).map(([ds, c]) => ({
    ds, sid: c.surgeonId || null, label: c.name || "", type: c.type || null, holiday: c.holiday || null,
  }));
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const ds = fmt(addD(mon, i));
    const day = { ds, i, svc: null, sat: null, night: null, nightKey: null, wkndFri: null, wkndSun: null, cover: covers.find(c => c.ds === ds) || null };
    if (hc[ds]) return day;
    if (w.dayCall && i <= 4) day.svc = ovr[ds] || w.dayCall;
    if (w.dayCall && i === 5) day.sat = ovr[ds] || w.dayCall;
    if (i <= 3 && n[NIGHT_KEYS[i]]) { day.night = n[NIGHT_KEYS[i]]; day.nightKey = NIGHT_KEYS[i]; }
    if (n.wknd && i === 4) day.wkndFri = n.wknd;
    if (n.wknd && i === 6) day.wkndSun = n.wknd;
    const ho = i === 6 && day.wkndSun ? handoffOn(w, ds) : null;
    if (ho && ho.to !== day.wkndSun && (!ho.from || ho.from === day.wkndSun)) day.handoff = { from: day.wkndSun, to: ho.to, at: ho.at, hour: ho.hour };
    return day;
  });
  return { mondayStr, isBackup: !!w.isBackup, days, covers };
}
// ---- end verbatim ----

// ---- Silvis adapter (Silvis's own; restates no Davenport rule) ----
// Prompt 31 Part B step B2. Shapes what the Silvis app holds into the ported counter's input, and the counter's output
// into the card's text. Every count comes from callTotalsFor above; nothing here reads a Davenport week's slots.
// Published data only (design D5 / D6): the Davenport weeks are the east_feed cache rows that are not forecast-marked
// (efIsForecastRow, east-feed.js - never east_forecast, east_overrides, stated weeks or the busy days); the Silvis days
// are the schedule map (every schedule_days row - never a Generate preview). Unknown is never zero (design D8): a site
// whose data is not in hand shows "?" in its cells and in the two totals, with the reason in a note.
const CT_UNKNOWN_DAVENPORT_ID = "(davenport-unknown)"; // a roster id no cached week can hold: the counter counts Silvis only
const CT_TITLE = "My call - Silvis + Davenport";
const CT_SUBTITLE = "only you see this";
const CT_PERIODS = [["month", "This month"], ["ytd", "Year to date"], ["year", "Full year"], ["rolling12", "12 months"]];
// The period table's lines (design 3.5): id, label, the counter's field, the site it needs (s Silvis, d Davenport,
// b both), and the strong / sub / top flags. Sub lines show only when the period has backup-week days.
const CT_ROWS = [
  { id: "silvis-primary", label: "Silvis primary days", k: "silvisP", site: "s" },
  { id: "silvis-backup", label: "Silvis backup days", k: "silvisB", site: "s" },
  { id: "dav-daycall", label: "Davenport day-call days", k: "dc", site: "d" },
  { id: "dav-nights", label: "Davenport weeknights", k: "nights", site: "d" },
  { id: "dav-weekend", label: "Davenport weekend days", k: "wknd", site: "d" },
  { id: "dav-holiday", label: "Davenport holiday days", k: "hol", site: "d" },
  { id: "dav-backup", label: "Davenport backup-week days", k: "dsgB", site: "d", strong: true },
  { id: "dav-backup-daycall", label: "day call", k: "dcB", site: "d", sub: true },
  { id: "dav-backup-nights", label: "weeknights", k: "nightsB", site: "d", sub: true },
  { id: "dav-backup-weekend", label: "weekend days", k: "wkndB", site: "d", sub: true },
  { id: "dav-backup-holiday", label: "holiday days", k: "holB", site: "d", sub: true },
  { id: "total", label: "Total call days (both sites)", k: "total", site: "b", strong: true, top: true },
  { id: "weighted", label: "Weighted (backup roles count 0.5)", k: "weighted", site: "b", strong: true },
];
const CT_MONTH_COLS = [
  { id: "silvisP", label: "Silvis P", k: "silvisP", site: "s" }, { id: "silvisB", label: "Silvis B", k: "silvisB", site: "s" },
  { id: "dav", label: "Davenport", k: "dsg", site: "d" }, { id: "davB", label: "Dav. backup", k: "dsgB", site: "d" },
  { id: "total", label: "Total", k: "total", site: "b" }, { id: "weighted", label: "Wtd", k: "weighted", site: "b" },
];
const CT_MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ctIsDay(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && fmt(parse(s)) === s; }
function ctMdy(ds) { return ctIsDay(ds) ? Number(ds.slice(5, 7)) + "/" + Number(ds.slice(8, 10)) + "/" + ds.slice(0, 4) : "?"; }
// ctCell(v, known): "?" when the site is not known (or the value is not a number), "-" for 0, an integer as is, a half
// with one decimal ("7.5").
function ctCell(v, known) {
  if (!known || typeof v !== "number" || !Number.isFinite(v)) return "?";
  if (v === 0) return "-";
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
// ctLocalDay(iso) -> the device-local YYYY-MM-DD of a timestamp, or null (the card's dates are the device's - D2).
function ctLocalDay(iso) {
  const t = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? fmt(new Date(t)) : null;
}
// ctPublishedRows(feedRows) -> [{ monday, data, fetchedAt }] by week Monday (stable: of two rows for one Monday the
// later in the cache wins in a map): the rows with a YYYY-MM-DD week_monday (a timestamp is read by its date), an object
// payload and no forecast marker.
function ctPublishedRows(feedRows) {
  const out = [];
  (Array.isArray(feedRows) ? feedRows : []).forEach(r => {
    if (!r || typeof r !== "object" || efIsForecastRow(r)) return;
    const monday = r.week_monday == null ? "" : String(r.week_monday).slice(0, 10);
    const data = r.data;
    if (!ctIsDay(monday) || !data || typeof data !== "object" || Array.isArray(data)) return;
    out.push({ monday, data, fetchedAt: r.fetched_at });
  });
  return out.sort((x, y) => (x.monday < y.monday ? -1 : x.monday > y.monday ? 1 : 0));
}

// callTotalsDeviceToday() -> the device's date (Davenport's parity contract, 2026-10-11: both apps' cards count to the
// DEVICE date, so the two cards agree on one phone). The rest of the app keeps the Central date.
function callTotalsDeviceToday() { return fmt(new Date()); }

// callTotalsWeeks(feedRows) -> { 'YYYY-MM-DD': data }: the published east_feed rows by week Monday, each payload as
// cached (the Silvis-side list the refresh adds rides along; the counter reads only the Davenport fields).
function callTotalsWeeks(feedRows) {
  const weeks = {};
  ctPublishedRows(feedRows).forEach(w => { weeks[w.monday] = w.data; });
  return weeks;
}

// callTotalsSilvisRows(schedule, roster) -> [{ day, primary_code, backup_code }] in date order, one per day of the
// schedule map: the roster entry's code upper-cased, null when the id has no roster code (never the id itself - the
// counter compares codes). A day covered from outside the roster has primary null.
function callTotalsSilvisRows(schedule, roster) {
  const codeOfId = {};
  (Array.isArray(roster) ? roster : []).forEach(s => {
    if (!s || typeof s !== "object" || typeof s.id !== "string" || !s.id) return;
    const c = s.code == null ? "" : String(s.code).trim().toUpperCase();
    codeOfId[s.id] = c || null;
  });
  const codeOf = (id) => (typeof id === "string" && Object.prototype.hasOwnProperty.call(codeOfId, id) ? codeOfId[id] : null);
  const src = schedule && typeof schedule === "object" && !Array.isArray(schedule) ? schedule : {};
  const rows = [];
  Object.keys(src).filter(ctIsDay).sort().forEach(day => {
    const a = src[day];
    if (!a || typeof a !== "object") return;
    rows.push({ day, primary_code: codeOf(a.primary), backup_code: codeOf(a.backup) });
  });
  return rows;
}

// callTotalsDayCoverHalves(schedule, roster, code) -> [{ day, delta }] in date order (Prompt 43): the days of the schedule
// map that carry a day cover (helpers.dayCoverOf - the ONE reading of a cover; without helpers.js loaded there is none)
// and involve this roster code: delta -0.5 where he is the day's primary (the counter counted 1), +0.5 where he is its
// cover (the counter counted nothing). [] for anything unreadable.
function callTotalsDayCoverHalves(schedule, roster, code) {
  const want = String(code || "").trim().toUpperCase();
  if (!want || typeof dayCoverOf !== "function") return [];
  const codeOfId = {};
  (Array.isArray(roster) ? roster : []).forEach(s => { if (s && typeof s === "object" && typeof s.id === "string" && s.id) codeOfId[s.id] = s.code == null ? "" : String(s.code).trim().toUpperCase(); });
  const is = (id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(codeOfId, id) && codeOfId[id] === want;
  const src = schedule && typeof schedule === "object" && !Array.isArray(schedule) ? schedule : {};
  const out = [];
  Object.keys(src).filter(ctIsDay).sort().forEach(day => {
    const a = src[day];
    const cov = a && typeof a === "object" ? dayCoverOf(a) : null;
    if (!cov) return;
    if (is(a.primary)) out.push({ day, delta: -0.5 });
    else if (is(cov.id)) out.push({ day, delta: 0.5 });
  });
  return out;
}
// callTotalsApplyHalves(totals, halves) -> totals, corrected in place: each half moves the Silvis primary count, the total
// and the weighted total of every period and month that holds its day - worked on or before today, scheduled after it,
// exactly as the counter files a day. A refused count (ok false) and an empty list are returned untouched.
function callTotalsApplyHalves(totals, halves) {
  const list = (Array.isArray(halves) ? halves : []).filter(h => h && ctIsDay(h.day) && (h.delta === 0.5 || h.delta === -0.5));
  if (!totals || totals.ok !== true || !list.length) return totals;
  const fix = (t) => {
    if (!t || !t.worked || !t.scheduled) return;
    list.forEach(h => {
      if (h.day < t.from || h.day > t.to) return;
      const b = h.day <= totals.today ? t.worked : t.scheduled;
      b.silvisP += h.delta; b.total += h.delta; b.weighted += h.delta;
    });
  };
  Object.keys(totals.periods || {}).forEach(k => fix(totals.periods[k]));
  (totals.months || []).forEach(fix);
  totals.dayCoverHalves = list.length;
  return totals;
}

// callTotalsInputs({ feedRows, feedState, idByCode, schedule, scheduleKnown, roster, personId, today })
//   feedRows / feedState: the east_feed cache rows and their load state (pending | ok | failed);
//   idByCode: the resolved { CODE: Davenport id, _source } map (null while loading, _source "failed" on a failed read);
//   schedule / scheduleKnown: the published Silvis day map and whether it was read; roster / personId: whose card;
//   today: 'YYYY-MM-DD' (the card passes callTotalsDeviceToday()).
//   -> { ok:false, error } (no roster entry / no roster code for personId)
//    | { ok:true, code, today, counter:{ weeks, roster, silvisRows, code, today }, davenport:{ known, why, fetchedAt },
//        silvis:{ known, why }, dayCoverHalves:[{ day, delta }] (Prompt 43 - [] when the Silvis side is unknown) }
//   An unknown Davenport side hands the counter no weeks and a placeholder roster id (it then counts Silvis only); an
//   unknown Silvis side hands it no rows. The card shows "?" for the unknown side - never the zeros the counter returns.
function callTotalsInputs(args) {
  const a = args && typeof args === "object" ? args : {};
  const roster = Array.isArray(a.roster) ? a.roster : [];
  const me = a.personId ? roster.find(s => s && typeof s === "object" && s.id === a.personId) : null;
  if (!me) return { ok: false, error: "no roster entry for " + (a.personId ? String(a.personId) : "this account") };
  const code = me.code == null ? "" : String(me.code).trim().toUpperCase();
  if (!code) return { ok: false, error: "no roster code for " + String(me.name || me.id) };
  const published = ctPublishedRows(a.feedRows);
  const idMap = a.idByCode;
  const davId = idMap && typeof idMap === "object" && Object.prototype.hasOwnProperty.call(idMap, code) && typeof idMap[code] === "string" && idMap[code] ? idMap[code] : null;
  let why = null;
  if (a.feedState === "pending") why = "the Davenport cache is still loading";
  else if (a.feedState !== "ok") why = "the Davenport cache could not be read";
  else if (!published.length) why = "no Davenport weeks are cached yet";
  else if (!idMap) why = "the Davenport roster is still loading";
  else if (idMap._source === "failed") why = "the Davenport roster could not be read";
  else if (!davId) why = "code " + code + " is not in the Davenport roster";
  const davKnown = !why;
  let newest = null, newestT = -Infinity;
  published.forEach(w => { const t = typeof w.fetchedAt === "string" ? Date.parse(w.fetchedAt) : NaN; if (Number.isFinite(t) && t > newestT) { newestT = t; newest = w.fetchedAt; } });
  const weeks = {};
  if (davKnown) published.forEach(w => { weeks[w.monday] = w.data; });
  const silKnown = a.scheduleKnown === true;
  return {
    ok: true, code, today: a.today,
    counter: { weeks, roster: [{ id: davKnown ? davId : CT_UNKNOWN_DAVENPORT_ID, name: code }], silvisRows: silKnown ? callTotalsSilvisRows(a.schedule, roster) : [], code, today: a.today },
    davenport: { known: davKnown, why, fetchedAt: davKnown ? newest : null },
    silvis: { known: silKnown, why: silKnown ? null : "the Silvis schedule is not loaded" },
    dayCoverHalves: silKnown ? callTotalsDayCoverHalves(a.schedule, roster, code) : [],
  };
}

// callTotalsCardModel(totals, inputs) -> the card's text (design 3.8):
//   { ok:false, title, subtitle, error } for a refused count, else { ok:true, title, subtitle, code, today, year,
//   davenportKnown, silvisKnown, ranges, periods:[{ key, label, from, to, rangeText, startsNote, rows:[{ id, label,
//   strong, sub, top, worked, scheduled, all, num }] }], monthCols:[{ id, label }], months:[{ month, label, pending,
//   beforeCache, afterCache, cells:{ colId: text } }], monthNotes, notes, dataLine, footnote }.
//   Cells are text ("?", "-", "3", "7.5"); `num` holds the numbers ({ worked, scheduled, all }) of a known row, else null.
//   A month that starts before the first cached Davenport week (range.dsgFrom; beforeCache) shows "?" in its Davenport
//   cells and totals: the Davenport app holds weeks there that the cache lacks, so a "-" or a part count would read as
//   the month's call. A month that ends after the last cached week (range.dsgTo, its Sunday; afterCache) shows the
//   counter's numbers, as the Davenport app's card does for every month (item 11: the same numbers for the same
//   period), and the month list carries the period chips' own note naming that week (merge review 10/14). The cache's
//   last week is not always Davenport's last published one: the in-app refresh caches the weeks ahead only while
//   contiguous (eastExtraWeeks), so the data line says "its last cached week" and, past such a gap, those months and
//   chips count the cached weeks only - the note says where they stop.
function callTotalsCardModel(totals, inputs) {
  if (!totals || totals.ok !== true) return { ok: false, title: CT_TITLE, subtitle: CT_SUBTITLE, error: totals && totals.error ? String(totals.error) : "the count was refused" };
  const inp = inputs || {};
  const dav = !!(inp.davenport && inp.davenport.known), sil = !!(inp.silvis && inp.silvis.known);
  const range = totals.range || {};
  const davFrom = dav && ctIsDay(range.dsgFrom) ? range.dsgFrom : null;
  const davTo = dav && ctIsDay(range.dsgTo) ? range.dsgTo : null;
  const known = (site) => (site === "s" ? sil : site === "d" ? dav : sil && dav);
  const throughNote = davTo ? "Davenport weeks are cached through " + ctMdy(davTo) + " - nothing later is counted." : "";
  const periods = CT_PERIODS.map(([key, label]) => {
    const p = totals.periods[key];
    const subsOn = dav && p.worked.dsgB + p.scheduled.dsgB > 0;
    const rows = CT_ROWS.filter(r => !r.sub || subsOn).map(r => {
      const k = known(r.site);
      const w = p.worked[r.k], s = p.scheduled[r.k], all = w + s;
      return { id: r.id, label: r.label, strong: !!r.strong, sub: !!r.sub, top: !!r.top, worked: ctCell(w, k), scheduled: ctCell(s, k), all: ctCell(all, k), num: k ? { worked: w, scheduled: s, all } : null };
    });
    const starts = [];
    if (davFrom && davFrom > p.from) starts.push("Davenport weeks are cached from " + ctMdy(davFrom) + " - nothing earlier is counted.");
    if (davTo && davTo < p.to) starts.push(throughNote);
    if (sil && ctIsDay(range.silvisFrom) && range.silvisFrom > p.from) starts.push("Silvis days start " + ctMdy(range.silvisFrom) + ".");
    return { key, label, from: p.from, to: p.to, rangeText: ctMdy(p.from) + " - " + ctMdy(p.to), startsNote: starts.join(" "), rows };
  });
  let anyBefore = false, anyAfter = false;
  const months = totals.months.map(m => {
    const pending = m.scheduled.total > 0;
    const beforeCache = !!davFrom && m.from < davFrom;
    const afterCache = !!davTo && m.to > davTo;
    if (beforeCache) anyBefore = true;
    if (afterCache) anyAfter = true;
    const cells = {};
    CT_MONTH_COLS.forEach(c => { cells[c.id] = ctCell(m.worked[c.k] + m.scheduled[c.k], known(c.site) && !(beforeCache && c.site !== "s")); });
    return { month: m.month, label: CT_MONTH_NAMES[Number(m.month.slice(5, 7)) - 1] + (pending ? " *" : ""), pending, beforeCache, afterCache, cells };
  });
  const monthNotes = ["* includes scheduled days (after today)"];
  if (anyBefore) monthNotes.push("? = before the first cached Davenport week (" + ctMdy(davFrom) + ") - not counted.");
  if (anyAfter) monthNotes.push(throughNote);
  const davWhy = (inp.davenport && inp.davenport.why) || "no data", silWhy = (inp.silvis && inp.silvis.why) || "no data";
  const notes = [];
  if (!dav) notes.push("Davenport numbers unavailable - " + davWhy + "; its cells and the totals show ?.");
  if (!sil) notes.push("Silvis numbers unavailable - " + silWhy + "; its cells and the totals show ?.");
  // Prompt 43: said only when a split day counts - a card without one reads exactly as before
  if (sil && totals.dayCoverHalves > 0) notes.push("Silvis: " + totals.dayCoverHalves + " day" + (totals.dayCoverHalves === 1 ? "" : "s") + " shared with a day cover count" + (totals.dayCoverHalves === 1 ? "s" : "") + " 0.5 - half for the primary, half for the cover. The Davenport app's card still counts such a day whole for the primary.");
  const refreshed = dav ? ctLocalDay(inp.davenport.fetchedAt) : null;
  const silPart = !sil ? "Silvis: not available (" + silWhy + ")"
    : ctIsDay(range.silvisFrom) ? "Silvis from " + ctMdy(range.silvisFrom) + " to " + ctMdy(range.silvisTo) : "Silvis: no days on file";
  const davPart = !dav ? "Davenport: not available (" + davWhy + ")"
    : "Davenport from " + ctMdy(davFrom) + " to " + ctMdy(range.dsgTo) + " (its last cached week" + (refreshed ? "; cache refreshed " + ctMdy(refreshed) : "") + ")";
  const footnote = "Worked = on or before " + ctMdy(totals.today) + " (this device's date); scheduled = after it. Davenport days are counted the way the Davenport app's Stats > Billing counts them: 12-hour units, each shift in the month it starts (a service day or a weeknight 1, the service Saturday and the weekend's Sunday 2 each, its Friday night 1, a day covered for a holiday or a swap 2); backup-week roles are listed apart. Silvis: one 07:00-07:00 day = 1. So one date can count more than once (a Davenport day-call day and a weeknight, or a Davenport day and a Silvis day). Weighted: every backup role (Silvis backup days, Davenport backup-week days) counts 0.5.";
  return {
    ok: true, title: CT_TITLE, subtitle: CT_SUBTITLE, code: totals.code, today: totals.today, year: Number(String(totals.today).slice(0, 4)),
    davenportKnown: dav, silvisKnown: sil,
    ranges: { silvisFrom: sil ? range.silvisFrom : null, silvisTo: sil ? range.silvisTo : null, davenportFrom: davFrom, davenportTo: dav ? range.dsgTo : null, refreshed },
    periods, monthCols: CT_MONTH_COLS.map(c => ({ id: c.id, label: c.label })), months, monthNotes, notes,
    dataLine: "Data: " + silPart + "; " + davPart + ".", footnote,
  };
}

// callTotalsCardFor(args) -> the card's model, the ONE call the Mine card makes (args: callTotalsInputs'). Crash-safe
// by contract: it runs while the app renders and the only error boundary above it is the whole app's, so anything that throws
// on malformed data comes back { ok:false, error } - the card then says "Totals unavailable", never zeros.
function callTotalsCardFor(args) {
  try {
    const inputs = callTotalsInputs(args);
    if (!inputs.ok) return { ok: false, title: CT_TITLE, subtitle: CT_SUBTITLE, error: inputs.error };
    return callTotalsCardModel(callTotalsApplyHalves(callTotalsFor(inputs.counter), inputs.dayCoverHalves), inputs);
  } catch (e) {
    return { ok: false, title: CT_TITLE, subtitle: CT_SUBTITLE, error: "the totals could not be computed (" + String((e && e.message) || e).slice(0, 160) + ")" };
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    NIGHT_KEYS, weekBillingUnits, weekBillingDetail, callTotalPeriods, callTotalsFor, handoffOn, weekHolders,
    CT_UNKNOWN_DAVENPORT_ID, callTotalsDeviceToday, callTotalsWeeks, callTotalsSilvisRows, callTotalsDayCoverHalves, callTotalsApplyHalves, callTotalsInputs, callTotalsCardModel, callTotalsCardFor,
  };
}
