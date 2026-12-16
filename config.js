// Silvis Call Schedule - Configuration & Constants
// Supabase config, DB helpers, data-loss safeguards, roster and palette.
// Ported from the Davenport (DSG) app: the client, safeguards, auth, dbAuth and
// biometric objects are carried over intact (the "bones"); every weekly-shift
// constant was removed. payloadLooksWiped / snapshots were retargeted to
// schedule_days + time_off + availability in Prompt 6 Slice A.

/* ═══════════════════════════════════════════════════
   SUPABASE SDK CAPTURE (Prompt 16 B8)
   ═══════════════════════════════════════════════════ */
// vendor/supabase.js (the supabase-js UMD build, loaded by index-source.html's
// loader right before this file) declares a global `var supabase`. This file
// declares its REST wrapper under the same name below, so the SDK is moved to
// window._supabaseSDK first (Realtime is its only use - getSupabaseRT) and the
// wrapper then takes the name with `var` (a legal redeclaration; a `const`
// would be a SyntaxError against the UMD's non-configurable var). The
// "supabase-sdk-ready" event is kept for the data-load effect's fallback
// listener. If the vendored file did not load, nothing is captured and
// getSupabaseRT() returns null: poll-only, as before.
(function () {
  try {
    const sdk = typeof window !== "undefined" ? window.supabase : undefined;
    if (sdk && typeof sdk.createClient === "function") {
      window._supabaseSDK = { createClient: sdk.createClient };
      if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") window.dispatchEvent(new CustomEvent("supabase-sdk-ready"));
    }
  } catch (e) { console.warn("supabase-js SDK capture failed (Realtime off, poll only):", e); }
})();

/* ═══════════════════════════════════════════════════
   SUPABASE CONFIG
   ═══════════════════════════════════════════════════ */
const SUPABASE_URL = "https://bzhsroegtagqhutbnsrp.supabase.co";
// Edge functions live under the project URL; there is no per-install setting
// for this any more (the Davenport per-install config row is gone).
const EDGE_FN_BASE = SUPABASE_URL + "/functions/v1";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ6aHNyb2VndGFncWh1dGJuc3JwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwMDg2NjUsImV4cCI6MjEwNTU4NDY2NX0.EFQ8ZS-7KOLIxoB205HeXEnZeWgqT4WjQl5HqBboRLM"; // public anon (publishable) key - safe in client code by design

// Lightweight Supabase REST client (no SDK dependency needed)
const dbHeaders = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, "Content-Type": "application/json" };

// Session-aware headers: returns headers with the logged-in user's JWT when a
// session is stored in localStorage, else falls back to anon-key headers.
// This is what every authenticated WRITE must use so RLS sees the real user.
// NOTE: this deliberately sends the stored token even if it is EXPIRED — an
// expired-token write must fail loudly (401) through each write's error
// contract, never silently degrade to an anon attempt. Reads use
// dbReadHeaders() below, which IS expiry-aware.
function dbAuthHeaders() {
  try {
    const token = localStorage.getItem("silvis-auth-token");
    if (token) return { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  } catch(e) { console.warn("dbAuthHeaders: session read failed, using anon:", e); }
  return dbHeaders;
}

// True when the stored JWT is present, decodable, and not within 30s of its
// exp. Defensive by design: ANY parse failure counts as stale (never throws).
function jwtIsFresh(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" && payload.exp * 1000 > Date.now() + 30000;
  } catch (e) {
    // Still "stale" by contract, but never silently: an undecodable token in
    // storage is worth a line in the console (Prompt 11 hardening).
    console.warn("jwtIsFresh: stored token is not a decodable JWT - treating it as stale:", e);
    return false;
  }
}

// READ headers: like dbAuthHeaders(), but if the stored token is expired or
// undecodable, fall back to ANON for this request instead of sending a dead
// token. Root fix for the cold-open race (2026-07-18): the data-load effect's
// first pass runs before the auth path refreshes a >1h-old token, so every
// read 401'd — wiping vacations state pre-PR#14 (the blob-mirror poison behind
// the office-digest incident) and toasting after it. The synced tables are
// anon-readable, so an anon first pass succeeds; reads that DO need identity
// (RLS-filtered rows) return [] and are repaired by the reloadTrigger second
// pass. WRITES must never use this — see dbAuthHeaders above.
function dbReadHeaders() {
  try {
    const token = localStorage.getItem("silvis-auth-token");
    if (token && jwtIsFresh(token)) return { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    if (token) console.warn("dbReadHeaders: stored token is expired/undecodable — reading as anon (auth refresh will restore it).");
  } catch(e) { console.warn("dbReadHeaders: session read failed, using anon:", e); }
  return dbHeaders;
}

// Prompt 16 A3 (session lifecycle). A tab or PWA kept open past the project's JWT
// expiry used to have every write fail 401 for the rest of its life: the token
// was refreshed only inside auth.getUser() (mount, biometric unlock). Two pieces:
//   - auth.ensureFresh(): refreshes the stored pair when the access token is
//     within AUTH_REFRESH_AHEAD_MS of its exp (or past it) and a refresh token
//     exists; called on visibilitychange -> visible, from the 60-second poll and
//     by authFetch before every listed write. Never throws.
//   - authFetch(url, init): the send path of db.insert / update / upsert, the
//     day-row CAS writes, every RPC and the two edge-function POSTs. It runs
//     ensureFresh first, rebuilds the auth headers AT SEND TIME (a header object a
//     caller built before the refresh would carry the old token), and on a 401
//     refreshes ONCE and retries the same request ONCE. When the refresh is
//     rejected the 401 is returned to the caller unchanged - every write's own
//     error contract still fires - and auth.sessionExpired flips (once) so the
//     component shows ONE persistent "sign in again" banner. dbAuthHeaders()
//     stays the source of truth and still sends an expired token: a dead write
//     fails loudly, never as anon.
const AUTH_REFRESH_AHEAD_MS = 5 * 60 * 1000;
// True when the token's exp is within `aheadMs` of now, already past, or the
// token cannot be decoded (an undecodable token needs a refresh as much as a
// dead one). Never throws.
function jwtExpiresWithin(token, aheadMs) {
  try {
    const payload = JSON.parse(atob(String(token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return !(typeof payload.exp === "number" && payload.exp * 1000 > Date.now() + (aheadMs || 0));
  } catch (e) { return true; }
}
// The decoded payload of a JWT ({ sub, email, exp, ... }) or null when the token
// is not decodable. Never throws. Prompt 16 B7: the pair a recovery / invite link
// carries is matched against the stored session by `sub` BEFORE anything is stored.
function jwtClaims(token) {
  try {
    const payload = JSON.parse(atob(String(token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload && typeof payload === "object" ? payload : null;
  } catch (e) { return null; }
}
// Review 9/27 Do first 7: what a GoTrue answer means for the stored session. ONLY 400 / 401 / 403 are a
// rejection - the token or the refresh token is dead (invalid_grant is 400, a bad / expired JWT 401 or 403).
// A 5xx (GoTrue or the gateway down, an HTML 502 page), 429 (rate limited) or 408 (timed out) is "network",
// and any other status GoTrue does not use for a dead token is "unexpected"; the session paths treat both like
// a thrown fetch (`!== "rejected"`): the stored pair is kept, no _deadRefresh, no session-expired banner, no
// sign-out, and the next attempt can still recover ("network" only picks the "Couldn't reach the server"
// wording of signIn / resetPassword). A brief Auth outage at open used to clear the session (getUser) or raise
// the banner (ensureFresh), and a good invite link was called dead (_probeLinkPair). 2xx -> "ok". Never throws.
function authAnswerKind(status) {
  const s = Number(status);
  if (s >= 200 && s < 300) return "ok";
  if (s === 400 || s === 401 || s === 403) return "rejected";
  if (s >= 500 || s === 429 || s === 408) return "network";
  return "unexpected";
}
// The server itself failing (a 5xx, or 408 timed out): signIn / resetPassword then say "Couldn't reach the server (HTTP n)
// - try again" whatever the body says - a JSON 503 "Service Unavailable" or 500 "Database error querying schema" gave the
// person no hint that trying again later works. A 429 is "network" too but keeps GoTrue's words ("only request this
// after 37 seconds"). Review of Do first 7 (10/2).
function authServerDown(status) {
  const s = Number(status);
  return s >= 500 || s === 408;
}
// ... and its words: GoTrue's own message rides along when the body is a JSON error (second review fixes, 10/2) - a
// persistent "Error sending recovery email" (an SMTP failure) or "Database error querying schema" keeps its diagnosis:
// "Couldn't reach the server (HTTP 500: Error sending recovery email) - try again". A body that is not JSON (an HTML 502
// page) or has no message gives the bare wording. One line, at most 140 characters of the server's text.
function authServerDownMessage(status, data) {
  const why = data && typeof data === "object" ? (data.msg || data.error_description || data.message) : null;
  const words = typeof why === "string" ? why.replace(/\s+/g, " ").trim().slice(0, 140) : "";
  return `Couldn't reach the server (HTTP ${status}${words ? ": " + words : ""}) - try again`;
}
// The session headers of the moment plus the caller's extras (Prefer, ...).
// Authorization / apikey / Content-Type always come from dbAuthHeaders() so a
// refresh that happened a moment ago is what goes out.
function withSessionHeaders(extra) {
  const out = { ...dbAuthHeaders() };
  Object.entries(extra || {}).forEach(([k, v]) => { if (!/^(authorization|apikey|content-type)$/i.test(k)) out[k] = v; });
  return out;
}
async function authFetch(url, init) {
  const opts = init || {};
  await auth.ensureFresh(); // best effort; a failure here still sends the stored token (which then 401s loudly)
  const send = () => fetch(url, { ...opts, headers: withSessionHeaders(opts.headers) });
  const res = await send();
  if (res.status !== 401) return res;
  // A 401 on a token that looked fresh (revoked, a rotated signing key, a clock
  // skew): refresh once and retry once. Nothing to retry with when there is no
  // session, and no second attempt once the session is known to be dead.
  if (!auth.getSession() || auth.sessionExpired) return res;
  const r = await auth.ensureFresh({ force: true });
  if (!r.ok) return res;
  return await send();
}

// The `supabase` wrapper is DELIBERATELY MINIMAL — it implements ONLY the two
// chains the app actually uses:
//   • supabase.from(t).select(cols).eq(col,val).single()  → { data, error }
//       .single() returns the FIRST row or null and never errors on zero rows
//       (maybeSingle semantics) — there is NO .maybeSingle(); use .single().
//   • supabase.from(t).upsert(row[, { onConflict }])       → { error }
// For insert/update/delete/order/limit/multiple-filters use db.* (below),
// dbAuth.*, or a raw fetch (see the time_off deletes in index-source.html).
// Any unsupported method throws a clear "not implemented" error. Previously an
// absent method threw a bare "x is not a function" TypeError, which callers'
// catch blocks swallowed — that silence masked a broken delete and a dead
// .maybeSingle() call in the signup path.
const _notImpl = (sig, hint) => () => {
  throw new Error(`supabase wrapper: ${sig} is not implemented — ${hint || "use db.*, dbAuth.*, or a raw fetch."}`);
};
// `var`, not `const`: the vendored supabase-js UMD declares a global of the same name (see the capture block at the top).
var supabase = {
  from: (table) => ({
    select: (cols) => ({
      eq: (col, val) => ({
        single: async () => {
          // Read path → expiry-aware headers (anon fallback on a dead token).
          const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=${cols}&${col}=eq.${val}`, { headers: dbReadHeaders() });
          // THROW on HTTP failure, exactly like db.query. Previously a failed
          // read returned {data:null, error:null}: a PostgREST error body is an
          // object with message/code and NO `error` key, so rows?.error was
          // undefined and rows?.[0] was undefined — failure was byte-identical
          // to "no such row", AND error:null actively claimed success. Every
          // caller reads only {data}, so a transient 5xx/429 (or a revoked
          // token, or an RLS-blocked read under the anon fallback) silently
          // meant "row absent". At the mount blob read that skipped the whole
          // load block WITHOUT arming loadFailedRef, so a later time_off
          // refresh autosaved default roster/counts/holidays over the real
          // blob and showed "Saved". A genuine empty result is HTTP 200 + []
          // and still returns {data:null} without throwing.
          if (!res.ok) {
            const body = await res.text().catch(() => "");
            throw new Error(`supabase.${table}.single() failed: HTTP ${res.status} ${body.slice(0, 200)}`);
          }
          const rows = await res.json();
          return { data: rows?.[0] || null, error: rows?.error || null };
        },
        maybeSingle: _notImpl(".eq().maybeSingle()", "use .single(), which already has maybeSingle semantics (first row or null, no error on zero rows)."),
        order: _notImpl(".eq().order()"),
        limit: _notImpl(".eq().limit()"),
        eq: _notImpl("chained .eq().eq()"),
      }),
      single: _notImpl(".select().single() without .eq()"),
      maybeSingle: _notImpl(".select().maybeSingle()"),
      order: _notImpl(".select().order()"),
      limit: _notImpl(".select().limit()"),
      in: _notImpl(".select().in()"),
    }),
    upsert: async (row, opts) => {
      // Write path -> authFetch (Prompt 16 A3): dbAuthHeaders() at send time, a refresh first when the token is
      // near its exp, one refresh + one retry on a 401.
      // opts.onConflict (Prompt 20 F1, supabase-js's option name): the unique column(s) the merge resolves on, sent as
      // ?on_conflict=. Without it PostgREST merges on the PRIMARY KEY - which for notification_preferences moves from
      // person_id to id in revision o, so the prefs save names person_id explicitly.
      const oc = opts && opts.onConflict ? `?on_conflict=${encodeURIComponent(opts.onConflict)}` : "";
      const res = await authFetch(`${SUPABASE_URL}/rest/v1/${table}${oc}`, {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify(row),
      });
      return { error: res.ok ? null : await res.text() };
    },
    insert: _notImpl("from().insert()", "use db.insert()."),
    update: _notImpl("from().update()", "use db.update()."),
    delete: _notImpl("from().delete()", "use a raw fetch (see the time_off deletes in index-source.html)."),
    eq: _notImpl("from().eq() without .select()"),
  }),
};

// db.queryAll pages at this size (Prompt 28 residual 4, Faraz 10/1). PostgREST answers at most max-rows rows per request
// (Supabase default 1000) and says nothing when it caps, so an unpaged read of a table past that size hands back its first
// 1000 rows as if they were all of them. availability grows by one row per No primary day (Prompt 28), so the app reads it
// - and time_off beside it - in pages: limit / offset of DB_PAGE until a short page (the PAY_PAGE pattern below;
// loadScheduleDays and the snapshot reader page the same way). DB_PAGE must not exceed the server's max-rows: a capped
// page would read as the short last one (an assumption - Supabase's default max-rows is 1000 and this project keeps it).
// Every page after the first starts ON the last row of the page before (one row of overlap, review 10/1), so a server that
// ignores offset is caught on the second request; DB_MAX_PAGES (about 200 000 rows) is only the backstop - the read
// THROWS there, it never loops and never returns what it has.
const DB_PAGE = 1000;
const DB_MAX_PAGES = 200;

// Extended DB helpers for new tables
const db = {
  async query(table, { eq, order, limit, offset, select, headers } = {}) {
    let url = `${SUPABASE_URL}/rest/v1/${table}?select=${select || "*"}`;
    if (eq) Object.entries(eq).forEach(([k, v]) => { url += `&${k}=eq.${v}`; });
    if (order) url += `&order=${order}`;
    if (limit) url += `&limit=${limit}`;
    if (offset) url += `&offset=${offset}`;
    // Read path → expiry-aware headers (anon fallback on a dead token). `headers` (review 10/1): db.queryAll passes the ones
    // it built once for its first page, so every page of one read goes out under one identity.
    const res = await fetch(url, { headers: headers || dbReadHeaders() });
    // HTTP failure THROWS, exactly like a network failure already does — a
    // failed read must never be indistinguishable from an empty table. (An
    // RLS-filtered read is HTTP 200 + [] — that's data, not an error, and
    // still returns [].) Every call site already try/catches (the network
    // path has exercised those catches for years); on failure they now keep
    // prior state instead of adopting a wrongly-empty []. The old silent-[]
    // contract let a failed time_off read wipe the vacations state and
    // poison the blob mirror (the 2026-07-18 office-digest incident).
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`db.query(${table}) failed: HTTP ${res.status} ${body.slice(0, 200)}`);
    }
    return await res.json();
  },
  // queryAll(table, { eq, order, select }): every row, in pages of DB_PAGE (see DB_PAGE above), through db.query, and a non-2xx
  // THROWS. `order` must be a TOTAL order ending on the table's unique `id` (e.g. "start_date.asc,id.asc"): offset pages over
  // tied rows may repeat one row and skip another. Every page must be an array of at most DB_PAGE rows. Any failed page
  // throws, so the caller's catch keeps its prior rows - a partial list is never returned as the table (CLAUDE.md: a failed
  // read must never look like an empty or a shorter table).
  // Review 10/1: (a) ONE identity per read - the read headers are built once, before page 1, and sent on every page; a token
  // that dies mid-read makes a later page 401 and throw instead of quietly going out as anon. Still, dbReadHeaders falls back
  // to anon when the token is stale at the start, so this is for tables anon may read IN FULL (availability, time_off: using
  // true) - an authenticated-only table (call_offers) answers anon 200 + [], which would read as an empty table; page such a
  // table with the user's token (readAuthOnlyTable's fresh-token gate, or the PAY_PAGE pattern), never through this as is.
  // (b) Offset pages are no snapshot: a row deleted or inserted before the page boundary between two requests shifts every
  // later row by one (one row skipped or one doubled). So each page after the first starts ON the last row of the page before
  // (offset advances by DB_PAGE - 1) and that row must come back first (same id); otherwise the read THROWS (the table changed
  // under it, or the server ignores offset) and the caller keeps its rows - the write's Realtime event or the next poll reads
  // again. A delete and an insert both before the boundary between the same two requests cancel out and are not seen; no row
  // of the list is then doubled or skipped relative to its own page's moment.
  async queryAll(table, { eq, order, select } = {}) {
    if (!/(^|,)id\.(asc|desc)$/.test(String(order || ""))) throw new Error(`db.queryAll(${table}) needs a total order ending on id (e.g. "start_date.asc,id.asc"), got "${order || ""}"`);
    const headers = dbReadHeaders();
    const keyOf = (r) => (r && typeof r === "object" && r.id !== undefined && r.id !== null) ? "id:" + r.id : "row:" + JSON.stringify(r);
    const all = [];
    let offset = 0;
    for (let page = 0; page < DB_MAX_PAGES; page++) {
      const rows = await db.query(table, { eq, order, select, limit: DB_PAGE, offset, headers });
      if (!Array.isArray(rows)) throw new Error(`db.queryAll(${table}) failed: page ${page + 1} is not an array`);
      if (rows.length > DB_PAGE) throw new Error(`db.queryAll(${table}) failed: page ${page + 1} has ${rows.length} rows (limit ${DB_PAGE} ignored)`);
      if (page === 0) { for (const r of rows) all.push(r); }
      else {
        if (!rows.length || keyOf(rows[0]) !== keyOf(all[all.length - 1])) throw new Error(`db.queryAll(${table}) failed: page ${page + 1} does not start on the last row of page ${page} (the table changed during the read, or the server ignores offset) - read again`);
        for (let i = 1; i < rows.length; i++) all.push(rows[i]);
      }
      if (rows.length < DB_PAGE) return all;
      offset += DB_PAGE - 1;
    }
    throw new Error(`db.queryAll(${table}) failed: more than ${DB_MAX_PAGES} pages of ${DB_PAGE} rows`);
  },
  // opts.returning (Prompt 21 step 2, Faraz 9/26; supabase-js v1's option name, as onConflict is for upsert): "minimal"
  // sends Prefer: return=minimal - PostgREST reads no column of the new row back and answers 201 with an empty body, so
  // a writer whose SELECT policies cannot see the row he has just written is not refused (return=representation is
  // INSERT ... RETURNING the row: 42501 -> HTTP 403 and the row is lost - Acton's audit rows of 9/24). With it a 2xx with
  // an empty body answers { data: null, error: null } (there is no row to hand back); a non-2xx, and a 2xx whose body is
  // not JSON (a proxy page), fail exactly as without it. Only logAudit passes it - it never reads the row back; every
  // other caller keeps return=representation (the default, and what any other value means).
  async insert(table, row, opts) {
    const minimal = !!(opts && opts.returning === "minimal");
    const res = await authFetch(`${SUPABASE_URL}/rest/v1/${table}`, {
      method: "POST", headers: { Prefer: minimal ? "return=minimal" : "return=representation" },
      body: JSON.stringify(row),
    });
    // Read the body as TEXT and check res.ok BEFORE parsing: a non-JSON error
    // body (an HTML 502/504 from a proxy) used to surface as a SyntaxError
    // instead of { error } with the HTTP status (Prompt 11 hardening).
    const text = await res.text().catch(() => "");
    let data = null;
    try { data = text ? JSON.parse(text) : null; }
    catch (e) {
      if (res.ok) { console.warn(`db.insert(${table}): 2xx with a non-JSON body`, text.slice(0, 120)); return { data: null, error: { message: `HTTP ${res.status} with a non-JSON body`, body: text.slice(0, 200) } }; }
      data = { message: `HTTP ${res.status} ${text.slice(0, 200)}`, status: res.status };
    }
    if (!res.ok) console.warn(`db.insert(${table}) failed: HTTP ${res.status}`, text.slice(0, 200));
    if (!res.ok && !data) data = { message: `HTTP ${res.status}`, status: res.status };
    // return=minimal: the body is never a row (PostgREST sends none) - data stays null; error is the default's.
    if (minimal) return { data: null, error: res.ok ? null : data };
    // On failure, return data:null (NOT the PostgREST error body) so callers'
    // `if (data)` success-guards can't mis-fire on the error object — that
    // false-success masked the RLS-blocked notifications insert. `error` still
    // carries the failure detail for callers that check it.
    return { data: res.ok ? (Array.isArray(data) ? data[0] : data) : null, error: res.ok ? null : data };
  },
  async update(table, id, data) {
    const res = await authFetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${id}`, {
      method: "PATCH", headers: { Prefer: "return=representation" },
      body: JSON.stringify(data),
    });
    // The matched rows come back too (RLS-7): an RLS-filtered PATCH is HTTP 200
    // with ZERO rows - nothing changed - and a caller must be able to tell that
    // from a real update. A 2xx with a non-JSON body counts as zero rows.
    const text = await res.text().catch(() => "");
    let rows = [];
    if (res.ok) {
      try { rows = JSON.parse(text); }
      catch (e) { console.warn(`db.update(${table}): 2xx with a non-JSON body (treated as no row updated)`, text.slice(0, 120)); rows = []; }
    } else console.warn(`db.update(${table}) failed: HTTP ${res.status}`, text.slice(0, 200));
    return { data: Array.isArray(rows) ? rows : [], error: res.ok ? null : (text || `HTTP ${res.status}`) };
  },
  async upsert(table, row, opts) {
    return supabase.from(table).upsert(row, opts);
  },
};

/* ═══════════════════════════════════════════════════
   DATA-LOSS SAFEGUARDS
   ═══════════════════════════════════════════════════
   Context: the May/June 2026 wipe happened because LOAD is permissive
   (only adopts fields that are present) while AUTOSAVE is unconditional
   (always writes the full blob from current state). Any transiently-empty
   state therefore decays the DB one-way. These helpers let the component
   refuse empty-over-real writes and keep recoverable snapshots. */

// A payload "looks wiped" when it carries NONE of the operational data that is
// expensive to recreate: no populated schedule day, no vacations, no
// availability statements. This deliberately ignores the roster / rules /
// settings (which default and are therefore always "present"). The daily
// predicate itself lives in helpers.js (payloadLooksWipedDaily, unit-tested);
// this name is kept because the guard sites and the snapshot code call it.
// NOTE: p.schedule / p.vacations / p.availability here are the reason
// buildStateBundle keeps those keys in the in-memory bundle even though blob
// writes strip them - this predicate IS their consumer.
// ---- Prompt 20 R2 (Faraz 9/25): notification preferences - the one save path, and a follower's own read ----
// save(owner, cur): owner { personId } (a surgeon, on_conflict=person_id) or { profileId } (a follower - his own
// user_profiles.id - on_conflict=profile_id, no person_id key); the row is helpers.js notifPrefSaveRequest's. A write, so
// db.upsert -> authFetch (the user's JWT, a refresh + one retry on a 401). An owner with neither / both keys writes
// nothing and answers { error }.
// loadFollower(profileId): GET ?select=*&profile_id=eq.<id> with the user's JWT -> { state: "ok", row } (row null when
// he has none yet: every flag on), { state: "unavailable" } for PostgREST's missing-column 400 (revision o not applied:
// the card says so and writes nothing), { state: "failed", error } for anything else - never an empty "ok".
// Prompt 30: save(owner, cur, opts) - opts.push true (the two push columns exist: pushColumns() read "ok") adds
// trade_updates_push / schedule_updates_push to the row (helpers.notifPrefSaveRequest); without it the body is exactly
// the pre-Prompt-30 one. pushColumns(): GET ?select=trade_updates_push,schedule_updates_push&limit=1 with the user's JWT ->
// "ok" (PostgREST knows both columns; RLS may answer [] - a 200 is the proof), "unavailable" (400 42703: the migration is
// not applied - the phone switches stay hidden and no save names them), "failed" (anything else). Never throws.
// Revision z (the day-before reminder as push, Faraz 10/20 D15): reminderPushColumn() is a probe of its OWN - GET
// ?select=shift_reminders_push&limit=1 -> "ok" / "unavailable" (400 42703 naming that column: revision z rolled back - it is
// applied since 2026-10-22 04:33:15Z) / "failed". It never widens pushColumns(), so a missing new column hides only the third phone switch, never
// the two live ones; save(owner, cur, { reminderPush: true }) names shift_reminders_push only after it read "ok".
const notifPrefsDb = {
  async save(owner, cur, opts) {
    const req = notifPrefSaveRequest(owner, cur, new Date().toISOString(), opts);
    if (!req) return { error: "notifPrefsDb.save: the owner must be exactly one of personId / profileId" };
    return db.upsert("notification_preferences", req.row, { onConflict: req.onConflict });
  },
  async pushColumns() {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/notification_preferences?select=trade_updates_push,schedule_updates_push&limit=1`, { headers: dbAuthHeaders() });
      if (res.ok) return "ok";
      const body = await res.text().catch(() => "");
      return res.status === 400 && /42703|does not exist/.test(body) && /_push/.test(body) ? "unavailable" : "failed";
    } catch (e) {
      return "failed";
    }
  },
  async reminderPushColumn() {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/notification_preferences?select=shift_reminders_push&limit=1`, { headers: dbAuthHeaders() });
      if (res.ok) return "ok";
      const body = await res.text().catch(() => "");
      return res.status === 400 && /42703|does not exist/.test(body) && /shift_reminders_push/.test(body) ? "unavailable" : "failed";
    } catch (e) {
      return "failed";
    }
  },
  async loadFollower(profileId) {
    if (typeof profileId !== "string" || !profileId) return { state: "failed", error: "no profile id" };
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/notification_preferences?select=*&profile_id=eq.${encodeURIComponent(profileId)}`, { headers: dbAuthHeaders() });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return { state: notifPrefReadFailureState(res.status, body), error: `HTTP ${res.status} ${body.slice(0, 160)}` };
      }
      const rows = await res.json();
      if (!Array.isArray(rows)) return { state: "failed", error: "unexpected response body" };
      return { state: "ok", row: rows[0] || null };
    } catch (e) {
      return { state: "failed", error: String((e && e.message) || e) };
    }
  },
};

// ---- Phone push (Prompt 30, Faraz 10/2: "Davenport's look, Silvis's own push"; sql/migrations/2026-10-03-push-notifications.sql) ----
// Web Push with VAPID through Silvis's OWN worker (sw.js, scope = the app folder) - no third-party push SDK (Davenport's push
// app and its worker at the origin root stay untouched; two of them on one origin conflict). The ONLY client file that names
// the four push RPCs (revision z added replace_push_subscription) and the edge function's two push routes:
//   pushDb.publicKey()   GET  <functions>/send-notification?vapid=public (no auth: the key is public) -> { state: "ok", key } |
//                        { state: "unavailable", status } (404 / 405 / 503 - the function is not deployed with push yet, or
//                        its VAPID secrets are missing) | { state: "failed", error }
//   pushDb.save(...)     POST rpc/save_push_subscription { p_endpoint, p_p256dh, p_auth, p_label } - the only write path
//   pushDb.saveReplacing(..., replaces)  POST rpc/replace_push_subscription { p_endpoint, p_p256dh, p_auth, p_label, p_replaces }
//                        (revision z): the same save, plus this account's earlier row for THIS device removed in the same
//                        transaction - the row whose endpoint hashes to `replaces` (the flag's ep). No well-formed hash, or the
//                        function missing (after a rollback - revision z is applied since 2026-10-22 04:33:15Z): the plain save
//                        above, the pre-z behaviour
//   pushDb.remove(ep)    POST rpc/delete_push_subscription { p_endpoint }
//   pushDb.status(ep)    POST rpc/push_subscription_status { p_endpoint } -> { state: "ok", saved, devices } | { state: "unavailable" } | { state: "failed" }
//   pushDb.sendTest()    POST <functions>/send-notification?push=test (the caller's own devices; every signed-in role)
// The endpoint travels only in a POST body - never in a URL, a log line, localStorage or the page. Writes and RPCs go through
// authFetch (the user's JWT, a refresh + one retry on a 401). A missing function (404 PGRST202 / 42883) is "unavailable" -
// never "off" (the card then says "available after the next update").
const pushRpcMissing = (status, text) => (Number(status) === 404 && /PGRST202/.test(String(text || ""))) || /42883/.test(String(text || ""));
const pushDb = {
  async publicKey() {
    try {
      const res = await fetch(`${EDGE_FN_BASE}/send-notification?vapid=public`, { cache: "no-store" });
      if (res.status === 404 || res.status === 405 || res.status === 503) return { state: "unavailable", status: res.status };
      if (!res.ok) return { state: "failed", error: `HTTP ${res.status}` };
      let j = null;
      try { j = await res.json(); } catch (e) { j = null; }
      const key = j && typeof j.publicKey === "string" ? j.publicKey : "";
      if (!/^B[A-Za-z0-9_-]{86}$/.test(key)) return { state: "failed", error: "the server's public key is malformed" };
      return { state: "ok", key };
    } catch (e) {
      return { state: "failed", error: String((e && e.message) || e) };
    }
  },
  async _rpc(name, body) {
    try {
      const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, { method: "POST", body: JSON.stringify(body) });
      const text = await res.text().catch(() => "");
      if (!res.ok) return { ok: false, status: res.status, error: text || `HTTP ${res.status}`, unavailable: pushRpcMissing(res.status, text) };
      let result = null;
      try { result = JSON.parse(text); } catch (e) { result = null; }
      if (!result || result.ok !== true) return { ok: false, status: res.status, error: "unexpected response from " + name, unavailable: false };
      return { ok: true, result };
    } catch (e) {
      return { ok: false, status: 0, error: String((e && e.message) || e), unavailable: false };
    }
  },
  save(endpoint, p256dh, auth, label) {
    return pushDb._rpc("save_push_subscription", { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_label: label || null });
  },
  // Revision z (the re-arm's stale rows, Faraz 10/20 D2 / D4): every check, refusal (PS001-PS007), the cap and the push.save
  // audit row stay save_push_subscription's - the server runs it after the delete, in one transaction (a refusal rolls the
  // delete back). The server never deletes another account's row or the endpoint being saved. Answers as save() does.
  async saveReplacing(endpoint, p256dh, auth, label, replaces) {
    if (typeof replaces !== "string" || !/^[0-9a-f]{16}$/.test(replaces)) return pushDb.save(endpoint, p256dh, auth, label);
    const r = await pushDb._rpc("replace_push_subscription", { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_label: label || null, p_replaces: replaces });
    return r.ok || !r.unavailable ? r : pushDb.save(endpoint, p256dh, auth, label);
  },
  remove(endpoint) {
    return pushDb._rpc("delete_push_subscription", { p_endpoint: endpoint });
  },
  async status(endpoint) {
    const r = await pushDb._rpc("push_subscription_status", { p_endpoint: endpoint });
    if (r.ok) return { state: "ok", saved: r.result.saved === true, devices: Number(r.result.devices) || 0 };
    return r.unavailable ? { state: "unavailable" } : { state: "failed", error: r.error, status: r.status };
  },
  async sendTest() {
    try {
      const res = await authFetch(`${EDGE_FN_BASE}/send-notification?push=test`, { method: "POST", body: "{}" });
      const text = await res.text().catch(() => "");
      let j = null;
      try { j = JSON.parse(text); } catch (e) { j = null; }
      const push = j && j.push && typeof j.push === "object" ? j.push : null;
      const error = j && typeof j.error === "string" ? j.error : (res.ok ? null : `HTTP ${res.status}`);
      // a function deployed before Prompt 30 reads ?push=test as an ordinary POST: 400 "unknown notification type" (an
      // empty body) - or a 200 without the push key. Its role gate runs BEFORE the body, so a viewer / follower / APP /
      // office caller gets 403 "not allowed: role ... may not send notifications" there; the Prompt 30 test route sits
      // before that gate and never answers 403 (integration 10/2 - test/data-layer.test.js [P30] cross pins).
      const notDeployed = res.status === 404 || res.status === 405 || (res.status === 400 && /unknown notification type/i.test(error || "")) || (res.status === 403 && /^not allowed: /.test(error || "")) || (res.ok && !push);
      return { ok: res.ok && !!push, status: res.status, push, error, notDeployed, notConfigured: res.status === 503 };
    } catch (e) {
      return { ok: false, status: 0, push: null, error: String((e && e.message) || e), notDeployed: false, notConfigured: false };
    }
  },
};
// pushDevice - this device's side (the worker, the browser's PushSubscription, the on-device flag). Every method answers and
// never throws. env() is injectable for tests: pushDevice.env = () => ({ nav, N, PM, ls, loc, mm, subtle, base, sleep, activeWaitMs }).
// The Silvis worker is found ONLY through getRegistrations() filtered to scope === the app folder AND script === <folder>sw.js
// (query stripped). NEVER navigator.serviceWorker.ready / getRegistration(url): on fkhan628.github.io both fall back to
// Davenport's origin-root registration (its scope covers the Silvis folder too) and would subscribe the wrong worker.
// The flag: localStorage["silvis-push-on-" + profileId] = { v: 1, ep: <first 16 hex of SHA-256(endpoint)>, at } - never the
// endpoint. The flows (contract section 3.4):
//   enable   - Davenport's requestPushPermission: Notification.requestPermission() is the FIRST await (Safari keeps the tap's
//              user gesture only that long), then the public key, the worker (active within 10 s), subscribe, save, flag,
//              and a read-back after 1.5 s ("Subscribed (as <name>)." or "granted, but not registered").
//   disable  - Turn off: delete this device's row, unsubscribe, clear the flag (the worker stays).
//   reset    - disable + unregister ONLY the Silvis push worker.
//   rearm    - on each start, never a prompt (Cowork 10/2 7:25 PM: Davenport's own update reset unregisters every other
//              worker on the origin, Silvis's included): permission granted + this account's flag + no worker / no
//              subscription -> register, subscribe silently, save; a changed endpoint is re-saved; a subscription without
//              this account's flag is asked about (status RPC) - ours: the flag comes back; not ours: unsubscribed locally.
//              Revision z (Faraz 10/20 D2 / D5): both saves replace this account's earlier row by the flag's hash
//              (saveReplacing), and a refused re-save of a changed endpoint answers needs-tap (it said "skipped" and the card
//              kept reading On while the server held no row for the current endpoint).
//   (enable and state, revision z D4 / D5: Enable replaces by this account's own flag hash too - a failed silent re-arm ends
//              in Enable; state() counts the flag as on only when its hash is the current subscription's.)
//   teardown - sign-out: delete the row with the still-valid token, THEN unsubscribe, clear the flag - capped (4 s).
//   dropForeign - a different account signing in on the in-place card: the previous account's subscription is unsubscribed
//              locally (its token is dead - the server drops the row on the next 404 / 410) and other accounts' flags go.
const pushDevice = {
  env() {
    const w = typeof window !== "undefined" ? window : {};
    let ls = null;
    try { ls = typeof localStorage !== "undefined" ? localStorage : null; } catch (e) { ls = null; }
    return {
      nav: typeof navigator !== "undefined" ? navigator : null,
      N: typeof Notification !== "undefined" ? Notification : null,
      PM: w.PushManager || null,
      ls,
      loc: typeof location !== "undefined" ? location : null,
      mm: typeof w.matchMedia === "function" ? (q) => w.matchMedia(q) : null,
      subtle: typeof crypto !== "undefined" && crypto && crypto.subtle ? crypto.subtle : null,
      base: null,
      sleep: (ms) => new Promise(r => setTimeout(r, ms)),
      activeWaitMs: 10000, // how long registration(true) waits for the worker to activate
    };
  },
  // The app folder (the head script's silvisResetBase, exposed as window.__silvisAppBase): the worker's scope.
  base() {
    const e = pushDevice.env();
    if (e.base) return e.base;
    try { if (typeof window !== "undefined" && typeof window.__silvisAppBase === "function") return window.__silvisAppBase(); } catch (x) { /* fall through */ }
    return new URL("./", (e.loc && e.loc.href) || "").href;
  },
  _support(e) {
    const nav = e.nav || {};
    const ua = String(nav.userAgent || ""), mtp = nav.maxTouchPoints;
    let dm = false;
    try { dm = !!(e.mm && e.mm("(display-mode: standalone)").matches); } catch (x) { dm = false; }
    return {
      ios: pushIsIOS(ua, mtp),
      standalone: pushIsStandalone(nav.standalone, dm),
      supported: !!(nav.serviceWorker && typeof nav.serviceWorker.getRegistrations === "function" && e.PM && e.N && typeof e.N.requestPermission === "function"),
      ua, mtp,
    };
  },
  label() {
    const s = pushDevice._support(pushDevice.env());
    return pushDeviceLabel(s.ua, s.mtp);
  },
  _readFlag(pid) {
    if (!pid) return null;
    try {
      const e = pushDevice.env();
      const raw = e.ls ? e.ls.getItem(PUSH_FLAG_PREFIX + pid) : null;
      const f = raw ? JSON.parse(raw) : null;
      return f && f.v === 1 && typeof f.ep === "string" ? f : null;
    } catch (x) { return null; }
  },
  _writeFlag(pid, ep) {
    try { pushDevice.env().ls.setItem(PUSH_FLAG_PREFIX + pid, JSON.stringify({ v: 1, ep, at: new Date().toISOString() })); return true; } catch (x) { return false; }
  },
  _clearFlag(pid) {
    try { if (pid) pushDevice.env().ls.removeItem(PUSH_FLAG_PREFIX + pid); } catch (x) { /* storage refused */ }
  },
  _clearOtherFlags(pid) {
    try {
      const ls = pushDevice.env().ls;
      const keys = [];
      for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (typeof k === "string" && k.indexOf(PUSH_FLAG_PREFIX) === 0 && k !== PUSH_FLAG_PREFIX + pid) keys.push(k); }
      keys.forEach(k => ls.removeItem(k));
    } catch (x) { /* storage refused */ }
  },
  async _hash(endpoint) {
    const d = await pushDevice.env().subtle.digest("SHA-256", new TextEncoder().encode(String(endpoint || "")));
    return Array.from(new Uint8Array(d)).slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
  },
  _keysOf(sub) {
    return { endpoint: String((sub && sub.endpoint) || ""), p256dh: pushB64u(sub.getKey("p256dh")), auth: pushB64u(sub.getKey("auth")) };
  },
  async _sub(reg) {
    try { return reg && reg.pushManager ? await reg.pushManager.getSubscription() : null; } catch (x) { return null; }
  },
  async _waitActive(reg, ms) {
    const until = Date.now() + ms;
    while (!reg.active && Date.now() < until) await new Promise(r => setTimeout(r, 100));
    return !!reg.active;
  },
  // registration(create): the Silvis push worker's registration or null. create: register <folder>sw.js at the folder scope
  // (updateViaCache "none": the browser re-checks sw.js on every navigation, bypassing the HTTP cache) and wait <= 10 s for it
  // to activate. THROWS only when the browser refuses the registration (enable / rearm catch it).
  async registration(create) {
    const e = pushDevice.env();
    const sw = e.nav && e.nav.serviceWorker;
    if (!sw || typeof sw.getRegistrations !== "function") return null;
    const base = pushDevice.base(), script = base + "sw.js";
    const strip = (u) => String(u || "").split("#")[0].split("?")[0];
    const ours = (r) => !!r && r.scope === base && [r.active, r.waiting, r.installing].some(w => !!w && strip(w.scriptURL) === script);
    const regs = await sw.getRegistrations();
    let reg = Array.from(regs || []).find(ours) || null;
    if (!create) return reg;
    if (!reg) {
      reg = await sw.register(script, { scope: base, updateViaCache: "none" });
      if (!reg || reg.scope !== base) throw new Error("the push worker registered at an unexpected scope");
    }
    if (!reg.active) await pushDevice._waitActive(reg, e.activeWaitMs || 10000);
    return reg;
  },
  async _subscribe(reg, keyB64u) {
    const pm = reg.pushManager;
    const opts = { userVisibleOnly: true, applicationServerKey: pushB64uDecode(keyB64u) };
    try { return await pm.subscribe(opts); }
    catch (err) {
      // a subscription made with an older server key (a rotation): drop it, subscribe again once
      if (!err || err.name !== "InvalidStateError") throw err;
      const old = await pm.getSubscription();
      if (old) await old.unsubscribe();
      return await pm.subscribe(opts);
    }
  },
  // enable(profileId, label, opts) - the Enable tap. opts { key (prefetched public key), name (for "Subscribed (as <name>)."),
  // readbackMs (default 1500) }. -> { ok, step, permission, message }.
  async enable(profileId, label, opts) {
    const o = opts || {};
    const e = pushDevice.env();
    const s = pushDevice._support(e);
    if (s.ios && !s.standalone) return { ok: false, step: "ios", permission: null, message: pushStateWords("ios-home-screen").line };
    if (!s.supported) return { ok: false, step: "unsupported", permission: null, message: "Not supported in this browser." };
    if (!profileId) return { ok: false, step: "signed-out", permission: null, message: "Sign in first - phone notifications belong to an account." };
    // (2) the permission FIRST - nothing is awaited before it
    let perm;
    try { perm = await e.N.requestPermission(); } catch (x) { perm = null; }
    if (typeof perm !== "string") perm = e.N.permission;
    if (perm !== "granted") return { ok: false, step: "permission", permission: perm, message: "Permission was not granted. If no question appeared, notifications are blocked for this site - see the line above." };
    // (3) the server's public key
    let key = typeof o.key === "string" && o.key ? o.key : null;
    if (!key) {
      const k = await pushDb.publicKey();
      if (k.state !== "ok") return { ok: false, step: "key", permission: perm, message: k.state === "unavailable" ? PUSH_UNAVAILABLE_TEXT : "Couldn't reach the server - check your connection, then tap Enable phone notifications again." };
      key = k.key;
    }
    // (4) the Silvis worker, active
    let reg = null;
    try { reg = await pushDevice.registration(true); } catch (x) { reg = null; }
    if (!reg || !reg.active || !reg.pushManager) return { ok: false, step: "worker", permission: perm, message: "Not ready yet - wait a few seconds and tap Enable phone notifications again." };
    // (5) subscribe
    let sub;
    try { sub = await pushDevice._subscribe(reg, key); }
    catch (x) { return { ok: false, step: "subscribe", permission: perm, message: "This browser refused the subscription (" + ((x && x.name) || "error") + ") - tap Reset subscription, then Enable." }; }
    let k;
    try { k = pushDevice._keysOf(sub); } catch (x) { k = null; }
    if (!k || !pushEndpointAllowed(k.endpoint)) {
      try { await sub.unsubscribe(); } catch (x) { /* best effort */ }
      return { ok: false, step: "save", permission: perm, message: k ? "this browser's push address is not one the app sends to - nothing was saved" : "this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)" };
    }
    // (6) save - a refusal unsubscribes what (5) made and writes no flag. Revision z (D4): this account's own flag on this
    // device names its earlier row (a failed silent re-arm ends here) - replaced in the same transaction; the server skips a
    // hash equal to the new endpoint's, and without a flag (or after a rollback of revision z - applied 2026-10-22 04:33:15Z)
    // this is the plain save
    const own = pushDevice._readFlag(profileId);
    const saved = await pushDb.saveReplacing(k.endpoint, k.p256dh, k.auth, label || null, own && own.ep);
    if (!saved.ok) {
      try { await sub.unsubscribe(); } catch (x) { /* best effort */ }
      return { ok: false, step: "save", permission: perm, message: pushErrorWords(saved.error, saved.status) };
    }
    // (7) the flag - this account's; another account's flag on this device goes (the endpoint is this account's now)
    try { pushDevice._writeFlag(profileId, await pushDevice._hash(k.endpoint)); } catch (x) { /* the read-back below says what is true */ }
    pushDevice._clearOtherFlags(profileId);
    // (8) read back after 1.5 s: the subscription is still there and the server holds it
    await e.sleep(typeof o.readbackMs === "number" ? o.readbackMs : 1500);
    const back = await pushDevice._sub(reg);
    const st = back && back.endpoint === k.endpoint ? await pushDb.status(k.endpoint) : null;
    const good = !!(st && st.state === "ok" && st.saved);
    return { ok: good, step: "done", permission: perm, action: saved.result.action, message: good ? "Subscribed (as " + (o.name || "this account") + ")." : "Permission granted, but this device is not registered yet - reload the app and check again." };
  },
  async disable(profileId) {
    let sub = null;
    try { sub = await pushDevice._sub(await pushDevice.registration(false)); } catch (x) { sub = null; }
    let error = null;
    if (sub) {
      const r = await pushDb.remove(String(sub.endpoint || ""));
      if (!r.ok) error = pushErrorWords(r.error, r.status);
      try { await sub.unsubscribe(); } catch (x) { /* best effort */ }
    }
    pushDevice._clearFlag(profileId);
    return { ok: !error, hadSub: !!sub, message: error ? "Phone notifications are off for this device, but the server's copy could not be removed (" + error + ") - it stops on its own." : "Phone notifications are off for this device." };
  },
  async reset(profileId) {
    const d = await pushDevice.disable(profileId);
    let unregistered = false;
    try {
      const reg = await pushDevice.registration(false); // ONLY the Silvis push worker - never another registration
      if (reg) unregistered = !!(await reg.unregister());
    } catch (x) { unregistered = false; }
    // push UX (d) (10/11): a Home Screen app has no reload - close and reopen it (a browser tab may reload)
    return { ok: d.ok, unregistered, message: "Reset done. Close and reopen the app (or reload the page), then tap Enable phone notifications." + (d.ok ? "" : " (" + d.message + ")") };
  },
  async rearm(profileId, label) {
    if (!profileId) return { action: "skipped" };
    const e = pushDevice.env();
    const s = pushDevice._support(e);
    if (!s.supported || (s.ios && !s.standalone)) return { action: "skipped" };
    if (e.N.permission !== "granted") return { action: "off-permission" }; // no call at all; the flag stays for a later re-allow
    const flag = pushDevice._readFlag(profileId);
    try {
      let reg = await pushDevice.registration(false);
      let sub = await pushDevice._sub(reg);
      if (sub) {
        const hash = await pushDevice._hash(sub.endpoint);
        if (flag && flag.ep === hash) return { action: "none" };
        if (flag) {
          // the browser handed this subscription a new endpoint (pushsubscriptionchange while the app was closed): re-save it,
          // replacing this account's row for the old one (revision z, D2). A refusal (PS007, PS006, offline) is needs-tap
          // (D5): the flag keeps the old hash, so state() reads Off and Enable - or the next start - replaces by it
          const k = pushDevice._keysOf(sub);
          const r = await pushDb.saveReplacing(k.endpoint, k.p256dh, k.auth, label || null, flag.ep);
          if (!r.ok) return { action: "needs-tap", error: pushErrorWords(r.error, r.status) };
          pushDevice._writeFlag(profileId, hash);
          return { action: "saved" };
        }
        // a subscription without this account's flag: ask the server whose it is
        const st = await pushDb.status(String(sub.endpoint || ""));
        if (st.state !== "ok") return { action: "skipped" };
        if (st.saved) { pushDevice._writeFlag(profileId, hash); return { action: "flag-restored" }; }
        try { await sub.unsubscribe(); } catch (x) { /* best effort */ }
        return { action: "dropped-foreign" };
      }
      if (!flag) return { action: "none" };
      // the three conditions hold: this device turned push on for this account, permission is still "granted", and the Silvis
      // worker or its subscription is gone - re-register and subscribe silently (permission is granted: no prompt)
      const k0 = await pushDb.publicKey();
      if (k0.state !== "ok") return { action: "needs-tap" };
      reg = await pushDevice.registration(true);
      if (!reg || !reg.active || !reg.pushManager) return { action: "needs-tap" };
      sub = await pushDevice._subscribe(reg, k0.key);
      const k = pushDevice._keysOf(sub);
      if (!pushEndpointAllowed(k.endpoint)) { try { await sub.unsubscribe(); } catch (x) { /* best effort */ } return { action: "needs-tap" }; }
      // revision z (D2): the wiped registration's row (the flag's hash) is replaced in the same transaction
      const r = await pushDb.saveReplacing(k.endpoint, k.p256dh, k.auth, label || null, flag.ep);
      if (!r.ok) { try { await sub.unsubscribe(); } catch (x) { /* best effort */ } return { action: "needs-tap" }; }
      pushDevice._writeFlag(profileId, await pushDevice._hash(k.endpoint));
      return { action: "resubscribed" };
    } catch (x) {
      return { action: "needs-tap" };
    }
  },
  async teardown(profileId, timeoutMs) {
    const work = (async () => {
      let sub = null;
      try { sub = await pushDevice._sub(await pushDevice.registration(false)); } catch (x) { sub = null; }
      if (sub) {
        // the row first, while the session is still valid; then the browser side
        try { await pushDb.remove(String(sub.endpoint || "")); } catch (x) { /* never blocks the sign-out */ }
        try { await sub.unsubscribe(); } catch (x) { /* never blocks the sign-out */ }
      }
      return { done: true, hadSub: !!sub };
    })();
    let timer = null;
    const cap = new Promise(r => { timer = setTimeout(() => r({ done: false, timedOut: true }), timeoutMs > 0 ? timeoutMs : 4000); });
    let out;
    try { out = await Promise.race([work, cap]); } catch (x) { out = { done: false, error: true }; }
    clearTimeout(timer);
    pushDevice._clearFlag(profileId);
    return out;
  },
  async dropForeign(profileId) {
    pushDevice._clearOtherFlags(profileId);
    try {
      const sub = await pushDevice._sub(await pushDevice.registration(false));
      if (!sub) return { action: "none" };
      const flag = pushDevice._readFlag(profileId);
      if (flag && flag.ep === await pushDevice._hash(sub.endpoint)) return { action: "kept" };
      await sub.unsubscribe();
      return { action: "unsubscribed" };
    } catch (x) {
      return { action: "failed" };
    }
  },
  // state(profileId) - no network: { state, label, device, permission, worker, hasSub, flag, ios, standalone, hostname }. The card
  // hands ios / device / standalone / hostname to helpers.pushStateWords (standalone picks an installed Android app's Blocked line).
  async state(profileId) {
    const e = pushDevice.env();
    const s = pushDevice._support(e);
    const permission = e.N && typeof e.N.permission === "string" ? e.N.permission : "unsupported";
    let reg = null, sub = null;
    if (s.supported && !(s.ios && !s.standalone)) {
      try { reg = await pushDevice.registration(false); } catch (x) { reg = null; }
      sub = await pushDevice._sub(reg);
    }
    // Revision z (D5): this account's flag counts as on only when its hash is the CURRENT subscription's - a flag left from
    // an endpoint the browser has since replaced (a refused re-save) reads Off with "tap Enable ... to turn it back on",
    // never "On" while the server holds no row for this endpoint. The hash in its own try: _hash needs crypto.subtle, and
    // without it (or on any throw) the reading is today's - the flag's presence alone.
    const f = pushDevice._readFlag(profileId);
    let flag = !!f;
    if (f && sub) {
      try { flag = f.ep === await pushDevice._hash(sub.endpoint); } catch (x) { flag = true; }
    }
    const label = pushDeviceLabel(s.ua, s.mtp);
    return {
      state: pushStateOf({ supported: s.supported, ios: s.ios, standalone: s.standalone, permission, hasReg: !!reg, hasSub: !!sub, flag }),
      label, device: label, permission, worker: reg ? (reg.active ? "active" : "installing") : "none", hasSub: !!sub, flag, ios: s.ios, standalone: s.standalone,
      hostname: (e.loc && e.loc.hostname) || "",
    };
  },
  // diagnose(profileId, signedInAs) -> Diagnose's one line (helpers.pushDiagLine): the status RPC for "saved on the server" and
  // the public key for "server key changed". Never the endpoint or the keys.
  async diagnose(profileId, signedInAs) {
    const st = await pushDevice.state(profileId);
    let sub = null;
    try { sub = await pushDevice._sub(await pushDevice.registration(false)); } catch (x) { sub = null; }
    let saved = false, savedWhy = null, devices = 0, keyChanged = false;
    if (sub) {
      const r = await pushDb.status(String(sub.endpoint || ""));
      if (r.state === "ok") { saved = r.saved; devices = r.devices; }
      else { saved = null; savedWhy = r.state === "unavailable" ? "the server is not updated yet" : "couldn't reach the server"; }
      const k = await pushDb.publicKey();
      try {
        const ask = sub.options && sub.options.applicationServerKey;
        if (k.state === "ok" && ask) keyChanged = pushB64u(ask) !== k.key;
      } catch (x) { keyChanged = false; }
    }
    return pushDiagLine({ worker: st.worker, permission: st.permission, subscribed: !!sub, saved, savedWhy, devices, signedInAs, keyChanged });
  },
};

// ---- Call pay (Faraz 9/27; sql/migrations/2026-09-27-call-pay.sql - applied 2026-09-28 01:15:26Z, recorded in docs/SCHEMA-REVIEW.md) ----
// The ONLY place the client names the two pay tables. Both are authenticated-only (never anon), so a read goes out only
// with a FRESH user token (dbAuthHeaders) - without one it answers { state: "skipped" } and the caller keeps what it has
// (an anon read would be refused, or answer 200 + [] - a failed read dressed as an empty one). Reads answer
//   { state: "ok", row | rows }       rows may be [] (a real empty month)
//   { state: "unavailable" }          the table does not exist (PostgREST 404 PGRST205 / 42P01 - helpers.payReadFailureState):
//                                     the cards say "Pay tracking is available after the next database update", no toast.
//                                     A guard since the apply (both tables exist): a missing table - a rollback, a rebuilt
//                                     project - still reads as that sentence, never as an empty list
//   { state: "failed", error }        anything else (a non-2xx, a non-array body, a network error) - never an empty "ok"
//   { state: "skipped" }              no fresh token - nothing was read
// Writes go through db / authFetch (the user's JWT, a refresh + one retry on a 401): saveSettings upserts the 'main' row;
// addLog POSTs with return=representation (the surgeon's select policy sees his own new row); updateLog / deleteLog read
// the matched rows back - 0 rows means refused (RLS filters silently) and answers { error: "0 rows ..." }.
// A pay read pages at this size (PostgREST caps every answer at max-rows, Supabase default 1000 - loadScheduleDays and the
// snapshot reader page the same way): the scheduler's year of call-ins could exceed it, and a capped 200 would drop the
// latest days' call-ins from Totals > Pay and the pay CSV without a word.
const PAY_PAGE = 1000;
const payDb = {
  _fresh() {
    let token = null;
    try { token = localStorage.getItem("silvis-auth-token"); } catch (e) { token = null; }
    return !!(token && jwtIsFresh(token));
  },
  // _read(path, paged): paged = limit / offset pages of PAY_PAGE until a short page (the path must carry a total order).
  async _read(path, paged) {
    if (!payDb._fresh()) return { state: "skipped" };
    try {
      const all = [];
      for (let offset = 0; ; offset += PAY_PAGE) {
        const url = paged ? `${path}&limit=${PAY_PAGE}&offset=${offset}` : path;
        const res = await fetch(`${SUPABASE_URL}/rest/v1/${url}`, { headers: dbAuthHeaders() });
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          return { state: payReadFailureState(res.status, body), error: `HTTP ${res.status} ${body.slice(0, 160)}` };
        }
        const rows = await res.json();
        if (!Array.isArray(rows)) return { state: "failed", error: "unexpected response body" };
        for (const r of rows) all.push(r);
        if (!paged || rows.length < PAY_PAGE) break;
      }
      return { state: "ok", rows: all };
    } catch (e) {
      return { state: "failed", error: String((e && e.message) || e) };
    }
  },
  async loadSettings() {
    const r = await payDb._read("call_pay_settings?select=*&id=eq.main");
    return r.state === "ok" ? { state: "ok", row: r.rows[0] || null } : r;
  },
  // loadLogs({ personId, from, to }): personId null = every row the caller may read (the scheduler); a surgeon passes his own.
  async loadLogs(opts) {
    const o = opts || {};
    const iso = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (!iso(o.from) || !iso(o.to)) return { state: "failed", error: "loadLogs needs from / to days" };
    const who = o.personId ? `&person_id=eq.${encodeURIComponent(o.personId)}` : "";
    return payDb._read(`call_pay_logs?select=*&day=gte.${o.from}&day=lte.${o.to}${who}&order=day.asc,created_at.asc,id.asc`, true);
  },
  async saveSettings(row) {
    return db.upsert("call_pay_settings", row, { onConflict: "id" });
  },
  async addLog(row) {
    // return=representation: the surgeon's select policy sees his own new row, so the insert reads it back (its id)
    try {
      const res = await authFetch(`${SUPABASE_URL}/rest/v1/call_pay_logs`, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(row) });
      const text = await res.text().catch(() => "");
      if (!res.ok) return { data: null, error: text || `HTTP ${res.status}` };
      let rows = [];
      try { rows = JSON.parse(text); } catch (e) { rows = []; }
      const first = Array.isArray(rows) ? rows[0] : null;
      return first ? { data: first, error: null } : { data: null, error: "0 rows: the call-in was not saved" };
    } catch (e) {
      return { data: null, error: String((e && e.message) || e) };
    }
  },
  async updateLog(id, patch) {
    const { data, error } = await db.update("call_pay_logs", encodeURIComponent(id), patch);
    if (error) return { data: null, error };
    return data.length ? { data: data[0], error: null } : { data: null, error: "0 rows: the call-in was not changed (not yours, or gone)" };
  },
  async deleteLog(id) {
    try {
      const res = await authFetch(`${SUPABASE_URL}/rest/v1/call_pay_logs?id=eq.${encodeURIComponent(id)}`, { method: "DELETE", headers: { Prefer: "return=representation" } });
      const text = await res.text().catch(() => "");
      if (!res.ok) return { error: text || `HTTP ${res.status}` };
      let rows = [];
      try { rows = JSON.parse(text); } catch (e) { rows = []; }
      return Array.isArray(rows) && rows.length ? { error: null } : { error: "0 rows: the call-in was not deleted (not yours, or gone)" };
    } catch (e) {
      return { error: String((e && e.message) || e) };
    }
  },
};

// ---- APP call days (Prompt 29, Faraz 10/1; sql/migrations/2026-10-02-app-call-days.sql - report-first; applied 2026-10-02) ----
// The ONLY client file that names the APP table app_call_days and its two functions (index-source.html and helpers.js never
// do). Decided 10/1: any day; one APP per day (the table's primary key); everyone signed in sees it, never anon / ?public=1;
// no e-mails - the save function writes the one audit row. The table is authenticated-only (no anon policy, anon's
// privileges revoked), so a read goes out only with a FRESH user token (dbAuthHeaders) - without one load() answers
// { state: "skipped" } and nothing is requested. load() answers
//   { state: "ok", rows, vacations, names }   rows = app_call_days (may be [] - no APP shift yet), vacations = app_time_off
//                                  (may be []), names = app_call_names() (display names of the holders of a shift or a vacation,
//                                  of the caller's own APP profile and - for the scheduler and the office - of every APP)
//   { state: "unavailable" }       the table or a function does not exist yet (404 PGRST205 / PGRST202 / 42P01 -
//                                  helpers.appDaysReadFailureState; revision ac's 400 42703 too): helpers.APP_DAYS_UNAVAILABLE_TEXT
//                                  ("APP shifts and vacations are available after the next database update."), no toast. Also what
//                                  a rollback leaves behind.
//   { state: "failed", error }     anything else (a non-2xx, a non-array body, a network error) - never an empty "ok"
//   { state: "skipped" }           no fresh token - nothing was read
// It stops at the first non-2xx: no further page and no names call after a failed table read. The rows are paged by
// APP_DAYS_PAGE (PostgREST's max-rows; a capped 200 would drop the latest days without a word). Ship review 10/2 - db.queryAll's
// guards (D15, review 10/1): every page after the first starts ON the last day of the page before (offset advances by
// APP_DAYS_PAGE - 1; `day` is the table's primary key) and that day must come back first, else "failed" (the table changed
// during the read, or the server ignores offset); a page longer than APP_DAYS_PAGE is "failed" (the limit ignored); past
// APP_DAYS_MAX_PAGES pages the read is "failed" - it never loops and never answers a partial list; ONE set of headers per read.
// save(profileId, add, clear, replace) is ONE POST to rpc/save_app_days with exactly p_profile / p_add / p_clear / p_replace
// (authFetch: the user's JWT; its single refresh-and-retry on a 401 never reached the function). Answers { ok: true, result }
// (the function's jsonb: ok, profile_id, added, removed, kept, absent, replaced, source, audit) or { ok: false, status,
// error } (error = the body text, the function's "APP_DAY_<TOKEN>: <text>" message inside - helpers.appDaysErrorWords).
// Prompt 35 (revision ac, Faraz 11/17 - sql/migrations/2026-11-17-app-shifts.sql, report-first): the shifts are TYPED - load()
// reads shift_type too (the key is day + shift_type + profile_id, so pages overlap on that key) and the APP vacations
// (app_time_off, authenticated-only, paged by start_date + id; answered as vacations); save()'s lists are [{ day, type }] and
// p_replace is the profile a scheduler's change takes the shift over from (null otherwise); saveVacations(profileId, add,
// remove) is ONE POST to rpc/save_app_vacations with exactly p_profile / p_add ([{ start, end }]) / p_remove (ids) - a change is a
// remove plus an add in one call. A database without revision ac answers the typed read 400 42703 (no such column) or 404: read
// as "unavailable" (helpers.appDaysReadFailureState), never as an empty list.
const APP_DAYS_PAGE = 1000;
const APP_DAYS_MAX_PAGES = 200;
const appDaysDb = {
  _fresh() {
    let token = null;
    try { token = localStorage.getItem("silvis-auth-token"); } catch (e) { token = null; }
    return !!(token && jwtIsFresh(token));
  },
  async load() {
    if (!appDaysDb._fresh()) return { state: "skipped" };
    const failed = async (res) => { const body = await res.text().catch(() => ""); return { state: appDaysReadFailureState(res.status, body), error: `HTTP ${res.status} ${body.slice(0, 160)}` }; };
    try {
      const headers = dbAuthHeaders();
      // one paged read per table: every page after the first starts ON the last row of the page before (its key compared), else
      // "failed" - the table changed during the read, or the server ignores offset
      const readAll = async (table, query, keyOf) => {
        const out = [];
        let offset = 0;
        for (let n = 0; n < APP_DAYS_MAX_PAGES; n++) {
          const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}&limit=${APP_DAYS_PAGE}&offset=${offset}`, { headers });
          if (!res.ok) return { res };
          const page = await res.json();
          if (!Array.isArray(page)) return { fail: `unexpected response body (${table})` };
          if (page.length > APP_DAYS_PAGE) return { fail: `${table} page ${n + 1} has ${page.length} rows (limit ${APP_DAYS_PAGE} ignored)` };
          if (n === 0) { for (const r of page) out.push(r); }
          else {
            const last = out[out.length - 1];
            if (!page.length || !page[0] || !last || keyOf(page[0]) !== keyOf(last)) return { fail: `${table} page ${n + 1} does not start on the last row of page ${n} (the table changed during the read, or the server ignores offset) - read again` };
            for (let i = 1; i < page.length; i++) out.push(page[i]);
          }
          if (page.length < APP_DAYS_PAGE) return { rows: out };
          offset += APP_DAYS_PAGE - 1;
        }
        return { fail: `${table}: more than ${APP_DAYS_MAX_PAGES} pages of ${APP_DAYS_PAGE} rows` };
      };
      const days = await readAll("app_call_days", "select=day,shift_type,profile_id,source,created_at&order=day.asc,shift_type.asc,profile_id.asc", (r) => r.day + "|" + r.shift_type + "|" + r.profile_id);
      if (days.res) return await failed(days.res);
      if (days.fail) return { state: "failed", error: days.fail };
      const rows = days.rows;
      const vac = await readAll("app_time_off", "select=id,profile_id,start_date,end_date,source,created_at&order=start_date.asc,id.asc", (r) => r.id);
      if (vac.res) return await failed(vac.res);
      if (vac.fail) return { state: "failed", error: vac.fail };
      // app_call_names() is stable: a GET (PostgREST runs it read-only), no body
      const nres = await fetch(`${SUPABASE_URL}/rest/v1/rpc/app_call_names`, { headers });
      if (!nres.ok) return await failed(nres);
      const names = await nres.json();
      if (!Array.isArray(names)) return { state: "failed", error: "unexpected response body (app_call_names)" };
      return { state: "ok", rows, vacations: vac.rows, names };
    } catch (e) {
      return { state: "failed", error: String((e && e.message) || e) };
    }
  },
  async save(profileId, add, clear, replace) {
    const body = { p_profile: profileId || null, p_add: Array.isArray(add) ? add : [], p_clear: Array.isArray(clear) ? clear : [], p_replace: typeof replace === "string" && replace ? replace : null };
    try {
      const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/save_app_days`, { method: "POST", body: JSON.stringify(body) });
      const text = await res.text().catch(() => "");
      if (!res.ok) return { ok: false, status: res.status, error: text || `HTTP ${res.status}` };
      let result = null;
      try { result = JSON.parse(text); } catch (e) { result = null; }
      if (!result || result.ok !== true) return { ok: false, status: res.status, error: "unexpected response from save_app_days: " + text.slice(0, 160) };
      return { ok: true, result };
    } catch (e) {
      return { ok: false, status: 0, error: String((e && e.message) || e) };
    }
  },
  async saveVacations(profileId, add, remove) {
    const body = { p_profile: profileId || null, p_add: Array.isArray(add) ? add : [], p_remove: Array.isArray(remove) ? remove : [] };
    try {
      const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/save_app_vacations`, { method: "POST", body: JSON.stringify(body) });
      const text = await res.text().catch(() => "");
      if (!res.ok) return { ok: false, status: res.status, error: text || `HTTP ${res.status}` };
      let result = null;
      try { result = JSON.parse(text); } catch (e) { result = null; }
      if (!result || result.ok !== true) return { ok: false, status: res.status, error: "unexpected response from save_app_vacations: " + text.slice(0, 160) };
      return { ok: true, result };
    } catch (e) {
      return { ok: false, status: 0, error: String((e && e.message) || e) };
    }
  },
};

// Prompt 31 Part A (A3, 10/16): the two functions of the revision x apply (sql/migrations/2026-10-14-east-vacations.sql) the
// client calls - nothing else in the App builds their URLs.
//   derivedVacDb.load()          GET rpc/silvis_derived_vacations (stable: PostgREST runs it read-only) - the East person's
//                                away / unreviewed ranges as (person_id, start_date, end_date), no East column; security
//                                definer, EXECUTE for authenticated only. readAuthOnlyTable's contract: no fresh token ->
//                                { state: "skipped" } and NO request (never an anon read); 2xx array -> { state: "ok", rows };
//                                the function missing (404 PGRST202 - the apply not run yet, or rolled back) ->
//                                { state: "unavailable" } (the App then shows today's picture - never an empty list read as
//                                "no vacations"); anything else -> { state: "failed", error } (the App keeps its last rows).
//   derivedVacDb.resetStale(day) POST rpc/east_vacation_reset_stale { p_from } through authFetch (the scheduler's JWT; the
//                                body refuses everyone else EV001) - the ONE review reset both refreshes run, with its own
//                                eastvac.review audit rows; ok -> { state: "ok", rows: [{ person_id, start, end, decision,
//                                reason }] } (the deleted rows); 404 PGRST202 -> { state: "unavailable" } (the caller runs its
//                                9/23 loop); anything else -> { state: "failed", status, error }. No ISO first day ->
//                                { state: "failed" } and NO request.
const derivedVacDb = {
  async load() {
    let token = null;
    try { token = localStorage.getItem("silvis-auth-token"); } catch (e) { token = null; }
    if (!token || !jwtIsFresh(token)) return { state: "skipped" };
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/silvis_derived_vacations?select=person_id,start_date,end_date&order=person_id.asc,start_date.asc,end_date.asc`, { headers: dbAuthHeaders() });
      if (!res.ok) { const body = await res.text().catch(() => ""); return { state: appDaysReadFailureState(res.status, body), error: `HTTP ${res.status} ${body.slice(0, 160)}` }; }
      const rows = await res.json();
      if (!Array.isArray(rows)) return { state: "failed", error: "unexpected response body (silvis_derived_vacations)" };
      return { state: "ok", rows };
    } catch (e) {
      return { state: "failed", error: String((e && e.message) || e) };
    }
  },
  async resetStale(pFrom) {
    if (typeof pFrom !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(pFrom)) return { state: "failed", status: 0, error: "no first day for the review reset" };
    try {
      const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/east_vacation_reset_stale`, { method: "POST", body: JSON.stringify({ p_from: pFrom }) });
      const text = await res.text().catch(() => "");
      if (!res.ok) return { state: pushRpcMissing(res.status, text) ? "unavailable" : "failed", status: res.status, error: text || `HTTP ${res.status}` };
      let rows = null;
      try { rows = JSON.parse(text); } catch (e) { rows = null; }
      if (!Array.isArray(rows)) return { state: "failed", status: res.status, error: "unexpected response from east_vacation_reset_stale: " + text.slice(0, 160) };
      return { state: "ok", rows: rows.filter(r => r && typeof r === "object").map(r => ({ person_id: r.person_id, start: String(r.start_date || "").slice(0, 10), end: String(r.end_date || "").slice(0, 10), decision: r.decision, reason: r.reason })) };
    } catch (e) {
      return { state: "failed", status: 0, error: String((e && e.message) || e) };
    }
  },
};

function payloadLooksWiped(p) {
  if (typeof payloadLooksWipedDaily === "function") return payloadLooksWipedDaily(p);
  // helpers.js not loaded (should never happen in the app - the loader order
  // is config, helpers, ...). Fail CLOSED: an unknown payload is treated as
  // wiped so the guard refuses the write rather than letting it through.
  console.warn("payloadLooksWiped: payloadLooksWipedDaily is not loaded - treating payload as wiped (write refused).");
  return true;
}

// Build the vacations map from time_off rows - the same shape the app's
// loadTimeOff produces ({ person_id: [[start, end, id, note], ...] }, sorted by
// start). Time off is VACATIONS ONLY at Silvis (there is no kind column and no
// no-call concept), so this is a single map.
const buildTimeOffMaps = (rows) => {
  const vac = {};
  (rows || []).forEach(r => {
    (vac[r.person_id] = vac[r.person_id] || []).push([r.start_date, r.end_date, r.id, r.note || null]);
  });
  const byStart = (a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
  Object.values(vac).forEach(a => a.sort(byStart));
  return vac;
};

// Snapshot payload -> the in-memory schedule map (helpers.js translator).
const scheduleMapFromDayRows = (rows) => {
  const sched = {};
  (rows || []).forEach(r => { if (r && r.day) sched[r.day] = dayRowToAssignment(r); });
  return sched;
};

// Snapshot helper. Before any destructive write, copy the row that is CURRENTLY
// persisted (not local state) into call_schedule_snapshots so it can always be
// restored by hand. Best-effort: never throws — a snapshot failure must not
// block the user, but it is surfaced to the console.
// PostgREST silently caps every response at max-rows (Supabase default 1000).
// The snapshot reader pages at this size, exactly like the app's own
// loadScheduleDays, because a snapshot that holds the first 1000 of 1200 days
// reports ok:true and a restore from it writes the missing 200 days EMPTY.
const SNAPSHOT_PAGE = 1000;
const snapshots = {
  // Reads the four persisted sources with the SAME identity the insert will
  // use (dbAuthHeaders). A FAILED READ MUST NOT LOOK LIKE AN EMPTY TABLE:
  // callers gate destructive actions on .ok, so every non-2xx returns
  // {ok:false} - the Davenport hollow-guard bug (`res.ok ? json : []` ->
  // "nothing to snapshot" -> {ok:true}) is exactly what this shape prevents.
  // Pages with limit/offset until a short page; a non-array body THROWS (it
  // is not an empty table either).
  async _readAll(path, label) {
    const all = [];
    let offset = 0;
    for (;;) {
      const sep = path.includes("?") ? "&" : "?";
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}${sep}limit=${SNAPSHOT_PAGE}&offset=${offset}`, { headers: dbAuthHeaders() });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`${label} read failed: HTTP ${res.status} ${body.slice(0, 160)}`);
      }
      const rows = await res.json();
      if (!Array.isArray(rows)) throw new Error(`${label} read failed: unexpected response body (not an array)`);
      for (const r of rows) all.push(r);
      if (rows.length < SNAPSHOT_PAGE) break;
      offset += SNAPSHOT_PAGE;
    }
    return all;
  },
  async capture(reason) {
    try {
      let cfgRows, dayRows, toRows, avRows, offerRows, periodRows;
      try {
        cfgRows = await this._readAll("call_schedule_data?id=eq.main&select=data,updated_at", "config");
        dayRows = await this._readAll("schedule_days?select=*&order=day.asc", "schedule_days");
        // id last (Prompt 28 residual 4): a total order, so the offset pages never repeat or skip a tied row
        toRows  = await this._readAll("time_off?select=*&order=start_date.asc,person_id.asc,id.asc", "time_off");
        avRows  = await this._readAll("availability?select=*&order=start_date.asc,person_id.asc,id.asc", "availability");
        // Prompt 14 P5 (Faraz 9/22): the offers and their periods are in scope too - captured here so a restore CAN bring
        // them back; the app's table applier does not write them yet (applyPayload reports notApplied; the app says PARTIAL).
        // Both tables are authenticated-read (never anon) - the writer's identity above reads them; a failed read
        // fails the capture like any other. The wipe guards (payloadLooksWipedDaily) do not consider them.
        offerRows  = await this._readAll("call_offers?select=*&order=day.asc,person_id.asc", "call_offers");
        periodRows = await this._readAll("call_periods?select=*&order=start_day.asc", "call_periods");
      } catch (e) {
        console.warn("Snapshot capture: source read failed", e);
        return { ok: false, error: String(e && e.message || e) };
      }
      const cfgRow = cfgRows[0] || null;
      let config = cfgRow && cfgRow.data;
      if (typeof config === "string") {
        // A blob that does not parse is CORRUPT, not empty: treating it as
        // empty let the snapshot be skipped with ok:true and a destructive
        // action proceed with nothing saved. Fail the capture instead.
        try { config = JSON.parse(config); }
        catch (e) {
          console.warn("Snapshot capture: the config blob is not valid JSON - refusing to snapshot (and so blocking the action)", e);
          return { ok: false, error: "config blob is not valid JSON: " + String(e && e.message || e) };
        }
      }
      const blobEmpty = !config || typeof config !== "object" || Object.keys(config).length === 0;
      // Skip ONLY when every table is empty AND the blob is empty - a genuine
      // 200 with nothing worth keeping. A real failure returned above, so an
      // empty DB still doesn't block a legitimate reset.
      if (dayRows.length === 0 && toRows.length === 0 && avRows.length === 0 && offerRows.length === 0 && periodRows.length === 0 && blobEmpty) {
        return { ok: true, skipped: "empty_or_missing" };
      }
      const data = { config: config || {}, schedule_days: dayRows, time_off: toRows, availability: avRows, call_offers: offerRows, call_periods: periodRows };
      const ins = await fetch(`${SUPABASE_URL}/rest/v1/call_schedule_snapshots`, {
        method: "POST",
        headers: { ...dbAuthHeaders(), Prefer: "return=minimal" },
        body: JSON.stringify({
          reason: reason || "manual",
          data: data,
          source_updated_at: (cfgRow && cfgRow.updated_at) || null,
        }),
      });
      if (!ins.ok) {
        const body = await ins.text().catch(() => "");
        console.warn(`Snapshot capture: insert failed (HTTP ${ins.status})`, body.slice(0, 200));
        return { ok: false, error: `snapshot insert failed: HTTP ${ins.status}` };
      }
      return { ok: true, counts: { schedule_days: dayRows.length, time_off: toRows.length, availability: avRows.length, call_offers: offerRows.length, call_periods: periodRows.length } };
    } catch (e) {
      console.warn("Snapshot capture failed:", e);
      return { ok: false, error: String(e) };
    }
  },
  // Returns an ARRAY on success, or NULL when the list could not be loaded.
  // Never [] on failure: the restore UI renders the same "No snapshots yet."
  // for an empty array, so a transient failure read as "you have no backups"
  // in exactly the moment someone is trying to recover. Callers must treat
  // null as "couldn't load" and offer a retry. (Deliberately keeps
  // dbAuthHeaders rather than the expiry-aware read headers: this table is
  // RLS-filtered to [] for anon, so an anon fallback would turn a detectable
  // 401 into an undetectable empty list.)
  async list(limit) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/call_schedule_snapshots?select=id,reason,source_updated_at,created_at&order=created_at.desc&limit=${limit || 25}`,
        { headers: dbAuthHeaders() }
      );
      if (!res.ok) {
        console.warn(`Snapshot list failed (HTTP ${res.status})`);
        return null;
      }
      return await res.json();
    } catch (e) { console.warn("Snapshot list failed:", e); return null; }
  },
  // Periodic safety net: capture at most once per maxAgeHours (default 6), so
  // corruption that never passes through a destructive button still has a
  // recent restore point without flooding the table.
  async captureIfStale(reason, maxAgeHours) {
    try {
      const hours = maxAgeHours || 6;
      const recent = await this.list(1);
      const newest = recent?.[0]?.created_at ? new Date(recent[0].created_at).getTime() : 0;
      if (Date.now() - newest < hours * 3600 * 1000) return { ok: true, skipped: "fresh" };
      return await this.capture(reason || "periodic");
    } catch (e) { console.warn("Snapshot captureIfStale failed:", e); return { ok: false, error: String(e) }; }
  },
  // Validate a snapshot / JSON-backup payload of the daily shape. Returns the
  // normalized payload or throws with a specific reason. Shared by restore()
  // and the Settings JSON import so both paths accept exactly the same thing.
  normalizePayload(payload) {
    if (!payload || typeof payload !== "object") throw new Error("payload is not an object");
    // These two sections replace live data. Only an explicit empty list means no days.
    const cfg = payload.config, days = payload.schedule_days;
    if (!Object.prototype.hasOwnProperty.call(payload, "config") || !cfg || typeof cfg !== "object" || Array.isArray(cfg)) throw new Error("config must be an object");
    if (!Object.prototype.hasOwnProperty.call(payload, "schedule_days") || !Array.isArray(days)) throw new Error("schedule_days must be an array of rows");
    const arr = (k) => {
      const v = payload[k];
      if (v === undefined || v === null) return [];
      if (!Array.isArray(v)) throw new Error(`${k} must be an array of rows`);
      return v;
    };
    const to = arr("time_off"), av = arr("availability");
    // Prompt 14 P5: optional (a backup from before the offer periods has neither key and still restores)
    const offers = arr("call_offers"), periods = arr("call_periods");
    const firstRow = new Map();
    days.forEach((r, i) => {
      if (!r || typeof r.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.day)) throw new Error(`schedule_days[${i}] has no valid day`);
      if (firstRow.has(r.day)) throw new Error(`Duplicate schedule day ${r.day} in rows ${firstRow.get(r.day)} and ${i + 1}`);
      firstRow.set(r.day, i + 1);
    });
    to.forEach((r, i) => { if (!r || !r.person_id || !r.start_date || !r.end_date) throw new Error(`time_off[${i}] is missing person_id/start_date/end_date`); });
    av.forEach((r, i) => { if (!r || !r.person_id || !r.kind || !r.start_date || !r.end_date) throw new Error(`availability[${i}] is missing person_id/kind/start_date/end_date`); });
    offers.forEach((r, i) => { if (!r || !r.person_id || !r.day || !r.role_pref) throw new Error(`call_offers[${i}] is missing person_id/day/role_pref`); if (!/^\d{4}-\d{2}-\d{2}/.test(String(r.day))) throw new Error(`call_offers[${i}] has no valid day`); });
    periods.forEach((r, i) => { if (!r || !r.start_day || !r.end_day) throw new Error(`call_periods[${i}] is missing start_day/end_day`); });
    return { config: cfg, schedule_days: days, time_off: to, availability: av, call_offers: offers, call_periods: periods };
  },
  // Restore a snapshot: config back into the call_schedule_data blob, the
  // schedule back into schedule_days THROUGH THE APP'S CAS SYNC (applySchedule,
  // passed in by the component - the same per-day compare-and-swap + wipe
  // guard every schedule write uses), then time_off / availability rows
  // upserted by id via applyTables (merge-duplicates; never deletes). A
  // restore is itself destructive, so the CURRENT state is snapshotted first
  // and the restore aborts if that capture fails.
  async restore(snapshotId, applySchedule, applyTables, onBlobWritten) {
    if (!snapshotId) return { ok: false, error: "No snapshot id" };
    if (typeof applySchedule !== "function") {
      return { ok: false, error: "restore() requires the app's schedule applier (the CAS sync path) - refusing to bypass it" };
    }
    if (typeof applyTables !== "function") {
      return { ok: false, error: "restore() requires the app's table applier (time_off / availability upserts) - refusing to bypass it" };
    }
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/call_schedule_snapshots?id=eq.${encodeURIComponent(snapshotId)}&select=id,reason,created_at,data`,
        { headers: dbAuthHeaders() }
      );
      if (!res.ok) return { ok: false, error: `Snapshot fetch failed (${res.status})` };
      const rows = await res.json();
      const snap = rows?.[0];
      const raw = snap && (typeof snap.data === "string" ? JSON.parse(snap.data) : snap.data);
      if (!raw) return { ok: false, error: "Snapshot not found or has no data" };
      const r = await this.applyPayload(raw, applySchedule, applyTables, "before_restore", onBlobWritten);
      if (!r.ok) return r;
      return { ...r, reason: snap.reason, created_at: snap.created_at };
    } catch (e) {
      console.warn("Snapshot restore failed:", e);
      return { ok: false, error: String(e) };
    }
  },
  // The shared apply step behind restore() and the JSON import. Order:
  // validate -> refuse an empty payload -> snapshot the current state (abort
  // if that fails) -> blob upsert -> onBlobWritten(config, ts) -> CAS schedule
  // apply -> table upserts. onBlobWritten (optional) lets the app adopt the
  // restored setup the moment it is in the DB, BEFORE the schedule leg arms
  // the autosave - otherwise the autosave wrote the pre-restore setup back
  // over it. A leg that fails after the blob landed returns ok:false with
  // blobRestored / scheduleRestored AND the blob it wrote, so the caller
  // reports a PARTIAL restore instead of a failure that "changed nothing".
  async applyPayload(raw, applySchedule, applyTables, preReason, onBlobWritten) {
    let payload;
    try { payload = this.normalizePayload(raw); }
    catch (e) { return { ok: false, error: "Backup shape invalid: " + (e && e.message || e) }; }
    const schedule = scheduleMapFromDayRows(payload.schedule_days);
    const vacations = buildTimeOffMaps(payload.time_off);
    if (payloadLooksWiped({ schedule, vacations, availability: payload.availability })) {
      return { ok: false, error: "Backup looks empty - refusing to restore it" };
    }
    const pre = await this.capture(preReason || "before_restore");
    if (!pre.ok) return { ok: false, error: "Couldn't snapshot the current state first - restore aborted, nothing changed (" + (pre.error || "unknown") + ")" };
    const ts = new Date().toISOString();
    const up = await db.upsert("call_schedule_data", { id: "main", data: payload.config, updated_at: ts });
    if (up && up.error) return { ok: false, error: "Config write failed: " + up.error };
    if (typeof onBlobWritten === "function") {
      try { onBlobWritten(payload.config, ts); }
      catch (e) { console.warn("applyPayload: onBlobWritten threw (the blob is written; the legs continue):", e); }
    }
    const counts = {
      schedule_days: payload.schedule_days.length,
      time_off: payload.time_off.length,
      availability: payload.availability.length,
    };
    // A leg that THROWS (a network exception in a bare fetch) is the same PARTIAL outcome as one that returns
    // ok:false - the blob is already written, so the caller must hear that, never "nothing was changed".
    let applied;
    try { applied = await applySchedule(schedule); }
    catch (e) { applied = { ok: false, error: String(e && e.message || e) }; }
    if (applied && applied.ok === false) {
      return { ok: false, error: applied.error || "Schedule apply failed", blobRestored: true, blob: payload.config, schedule, ts, counts };
    }
    let tables;
    // P5: call_offers / call_periods ride along to the app's table applier (it upserts them once part 3 wires it;
    // an older applier destructures time_off / availability only and ignores the two keys)
    try { tables = await applyTables({ time_off: payload.time_off, availability: payload.availability, call_offers: payload.call_offers, call_periods: payload.call_periods }); }
    catch (e) { tables = { ok: false, error: String(e && e.message || e) }; }
    if (tables && tables.ok === false) {
      return { ok: false, error: tables.error || "Table restore failed", blobRestored: true, scheduleRestored: true, blob: payload.config, schedule, ts, counts: { ...counts, ...(tables.counts || {}) } };
    }
    // P5 (9/23 review): the offer tables are counted as *_in_backup; whether they were WRITTEN is the applier's to say
    // (call_offers_upserted / call_periods_upserted, once part 3 wires the upsert) - an applier that returns no such
    // count for a non-empty table did not write it, and notApplied names it so the audit row never claims a restore
    const tableCounts = tables && tables.counts ? tables.counts : {};
    const notApplied = ["call_offers", "call_periods"].filter((k) => payload[k].length > 0 && !(k + "_upserted" in tableCounts));
    return {
      ok: true, blob: payload.config, schedule, ts,
      counts: {
        ...counts,
        call_offers_in_backup: payload.call_offers.length,
        call_periods_in_backup: payload.call_periods.length,
        ...tableCounts,
      },
      ...(notApplied.length ? { notApplied } : {}),
    };
  },
};

/* ═══════════════════════════════════════════════════
   CONSTANTS
   ═══════════════════════════════════════════════════ */
const DAY_HDR = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const MO = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const PAL = [
  { tx:"#0e6fa8", bd:"#a8d4f0", tg:"#e8f4fc" },
  { tx:"#a8306a", bd:"#e8a0c8", tg:"#fce8f4" },
  { tx:"#1a8040", bd:"#a0d8b0", tg:"#e8fce8" },
  { tx:"#8a7010", bd:"#e0d090", tg:"#faf4e0" },
  { tx:"#6030a8", bd:"#c0a8e8", tg:"#f0e8fc" },
  { tx:"#2868a8", bd:"#a0c8e8", tg:"#e8f0fc" },
  { tx:"#a85820", bd:"#e8c0a0", tg:"#fcf0e8" },
];

// Pinned surgeon colors keyed by roster CODE (stable across roster order and
// renames). tx = accent (labels, chips), bd = border, tg = soft background.
// FAK keeps the slate blue he has in the Davenport app.
const SURGEON_COLOR_BY_CODE = {
  "FAK": { tx:"#2c5888", bd:"#9cb8d4", tg:"#dde8f4" }, // Khan     - slate blue
  "MAB": { tx:"#8a6a10", bd:"#e0c870", tg:"#fcf3d0" }, // Burchett - warm mustard
  "BDA": { tx:"#3a7048", bd:"#a8c8a8", tg:"#e4f0e0" }, // Acton    - sage green
  "AFP": { tx:"#b06050", bd:"#e8b0a0", tg:"#fcdcd0" }, // Philip   - soft coral
  "NF":  { tx:"#2a3040", bd:"#707888", tg:"#d8dce4" }, // Fierce   - deep charcoal
  "SRK": { tx:"#a04878", bd:"#e0a8c4", tg:"#fce0ec" }, // Sarkar   - dusty rose
};

// Colors for a surgeon by code, last name or id; falls back to the indexed
// palette for anyone not pinned (a future hire).
function surgeonColors(codeOrName, idx) {
  if (codeOrName && SURGEON_COLOR_BY_CODE[codeOrName]) return SURGEON_COLOR_BY_CODE[codeOrName];
  const hit = INIT_SURGEONS.find(s => s.name === codeOrName || s.id === codeOrName);
  if (hit && SURGEON_COLOR_BY_CODE[hit.code]) return SURGEON_COLOR_BY_CODE[hit.code];
  return PAL[(idx || 0) % PAL.length];
}

// Roster fallback for a fresh install; the live roster loads from the
// call_schedule_data blob. Shape: { id, name (last name), code (3-letter chip),
// fullName, active, roles }. NO contact fields: contact data never enters the
// repo or any anon-readable table (guide section 3.1). There is no Atwell.
const INIT_SURGEONS = [
  { id:"s1", name:"Khan", code:"FAK", fullName:"Faraz Khan", active:true, roles:["surgeon","scheduler","admin"] },
  { id:"s2", name:"Burchett", code:"MAB", fullName:"Michael Burchett", active:true, roles:["surgeon"] },
  { id:"s3", name:"Acton", code:"BDA", fullName:"Benjamin Acton", active:true, roles:["surgeon"] },
  { id:"s4", name:"Philip", code:"AFP", fullName:"Andrew Philip", active:true, roles:["surgeon"] },
  { id:"s5", name:"Fierce", code:"NF", fullName:"Nathan Fierce", active:true, roles:["surgeon"] },
  { id:"s6", name:"Sarkar", code:"SRK", fullName:"", active:true, roles:["surgeon"] },
];

// Lazily-created Supabase JS client for Realtime only (the REST wrapper above
// carries every read/write). The SDK arrives as an ES module (see the module
// script in index-source.html; since Prompt 16 B8 the vendored UMD, captured
// at the top of this file), so this returns null if it did not load; the
// data-load effect retries on the "supabase-sdk-ready" event and falls back to
// its 60s poll if Realtime never comes up.
let _supabaseRT = null;
function getSupabaseRT() {
  try {
    if (_supabaseRT) return _supabaseRT;
    const sdk = window._supabaseSDK;
    if (!sdk || typeof sdk.createClient !== "function") return null;
    // Prompt 16 A3: the client used to be created with the anon key only, so the
    // authenticated-only tables (notifications, trades, offers, periods, reviews) never
    // streamed. A bare realtime.setAuth(token) is NOT enough with supabase-js 2.x: the
    // SDK re-pulls the token from its own `accessToken` callback on connect, on every
    // heartbeat and after each channel join, and without one it falls back to the anon
    // key (the 9/23 review of A3). So the client is created with the documented
    // third-party-auth option: it asks the app for the stored token every time it needs
    // one (null -> the SDK uses the anon key itself), which also means a new pair
    // stored by auth._saveSession propagates by itself on the next heartbeat. With this
    // option `client.auth` is a throwing proxy - the app never touches it (channel /
    // removeChannel only; pinned in test/data-layer.test.js).
    _supabaseRT = sdk.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      accessToken: async () => { try { const s = auth.getSession(); return (s && s.access_token && jwtIsFresh(s.access_token)) ? s.access_token : null; } catch (e) { return null; } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // ... and hand it the stored token right away as well (only a fresh one); auth._saveSession
    // re-applies every new token (sign-in, refresh, the recovery / invite hash) so the
    // channel gets its access_token frame without waiting for the next heartbeat.
    try {
      const s = auth.getSession();
      if (s && s.access_token && jwtIsFresh(s.access_token)) auth.applyRealtimeAuth(s.access_token);
    } catch (e) { console.warn("Realtime: could not apply the session token at client creation:", e); }
    return _supabaseRT;
  } catch (e) { console.warn("Realtime client unavailable (poll only):", e); return null; }
}

/* ═══════════════════════════════════════════════════
   SUPABASE AUTH HELPERS
   ═══════════════════════════════════════════════════ */
const AUTH_TOKEN_KEY = "silvis-auth-token";
const AUTH_REFRESH_KEY = "silvis-auth-refresh";

const auth = {
  // Get stored session
  getSession() {
    try {
      const token = localStorage.getItem(AUTH_TOKEN_KEY);
      const refresh = localStorage.getItem(AUTH_REFRESH_KEY);
      return token ? { access_token: token, refresh_token: refresh } : null;
    } catch(e) { console.warn("auth.getSession: session read failed (reads as signed out):", e); return null; }
  },

  // Store session. Every new pair passes here (password sign-in, a refresh, the
  // recovery / invite hash), so this is also where the session-expired state is
  // cleared and the Realtime client learns the new token (Prompt 16 A3).
  _saveSession(data) {
    try {
      if (data?.access_token) {
        localStorage.setItem(AUTH_TOKEN_KEY, data.access_token);
        if (data.refresh_token) localStorage.setItem(AUTH_REFRESH_KEY, data.refresh_token);
      }
    } catch(e) { console.warn("Couldn't store session (you may be signed out on reload):", e); }
    if (data?.access_token) {
      auth._deadRefresh = null;
      auth._setExpired(false);
      auth.applyRealtimeAuth(data.access_token);
    }
  },

  // ---- Prompt 16 A3: session lifecycle ----
  // sessionExpired: the stored pair is known dead (a refresh was rejected, or a
  // 401 arrived with no refresh token). Read synchronously by the write paths
  // (no toast beside the banner, no second refresh) and mirrored into the
  // component through onSessionChange ("expired" / "restored").
  sessionExpired: false,
  _expiredToken: null,   // the access token that was current when the flag was raised
  _deadRefresh: null,    // the refresh token GoTrue rejected - not retried for the same pair
  _refreshing: null,     // single flight: concurrent writes share one refresh request
  _listeners: [],
  onSessionChange(cb) {
    if (typeof cb !== "function") return () => {};
    auth._listeners.push(cb);
    return () => { auth._listeners = auth._listeners.filter(f => f !== cb); };
  },
  _emit(kind) {
    auth._listeners.slice().forEach(cb => { try { cb(kind); } catch (e) { console.warn("auth.onSessionChange listener threw:", e); } });
  },
  // Flips the flag and emits ONLY on a transition - a banner that is already up
  // is never shown a second time, and every failing write after the first is
  // silent about it.
  _setExpired(v) {
    const next = !!v;
    if (next === auth.sessionExpired) { if (next) { try { auth._expiredToken = (auth.getSession() || {}).access_token || null; } catch (e) {} } return; }
    auth.sessionExpired = next;
    try { auth._expiredToken = next ? ((auth.getSession() || {}).access_token || null) : null; } catch (e) { auth._expiredToken = null; }
    auth._emit(next ? "expired" : "restored");
  },
  // Hands the session token to the Realtime client so the authenticated-only
  // tables stream. `token` defaults to the stored one (biometric unlock signs in
  // with the token that was already stored - no new pair, so the mount path
  // calls this without an argument). Never throws. The client's own `accessToken`
  // callback (getSupabaseRT) is what keeps the token right across heartbeats and
  // re-joins; this explicit push only makes the change immediate.
  applyRealtimeAuth(token) {
    try {
      const t = token || (auth.getSession() || {}).access_token;
      if (!t) return false;
      const rt = (typeof getSupabaseRT === "function") ? getSupabaseRT() : null;
      if (!rt || !rt.realtime || typeof rt.realtime.setAuth !== "function") return false;
      const p = rt.realtime.setAuth(t);
      if (p && typeof p.catch === "function") p.catch(e => console.warn("Realtime setAuth failed (poll still covers the tables):", e));
      return true;
    } catch (e) { console.warn("Realtime setAuth failed (poll still covers the tables):", e); return false; }
  },
  // ONE refresh request at a time, whoever asks: ensureFresh (the poll, a tab
  // coming back, every authFetch) and getUser (mount, biometric unlock) all join
  // the in-flight request instead of POSTing the same refresh token twice - GoTrue
  // tolerates a reused refresh token only inside its reuse interval; outside it the
  // whole token family is revoked and the person is signed out (the 9/23 review of
  // A3). keepOnReject: the shared request never clears the stored pair itself;
  // each caller decides (ensureFresh flags the session expired and keeps the pair,
  // getUser clears it so the sign-in card follows).
  _refreshShared(refreshToken) {
    if (!auth._refreshing) auth._refreshing = auth._refresh(refreshToken, { keepOnReject: true }).finally(() => { auth._refreshing = null; });
    return auth._refreshing;
  },
  // Refreshes the stored pair when the access token is within
  // AUTH_REFRESH_AHEAD_MS of its exp (or past it, or undecodable) and a refresh
  // token exists; { force: true } refreshes regardless of exp (a 401 on a token
  // that looked fresh). Returns { ok, expired, refreshed, reason } and NEVER
  // throws. A rejected refresh raises sessionExpired (once) and KEEPS the stored
  // pair: dbAuthHeaders() goes on sending the dead token so every write fails
  // loudly (401) instead of degrading to anon, until a sign-in stores a new
  // pair. A network error is not an expiry - a thrown fetch or any answer but
  // 400 / 401 / 403 (Do first 7: a 5xx, 429, 408). A pair GoTrue already rejected is
  // not sent again (no chatter from the poll / the writes); a different pair in
  // storage (a new sign-in) is tried afresh.
  async ensureFresh(opts) {
    try {
      const session = auth.getSession();
      if (!session || !session.access_token) return { ok: false, expired: false, refreshed: false, reason: "signed_out" };
      if (auth.sessionExpired && session.access_token !== auth._expiredToken) auth._setExpired(false); // a new pair since the flag
      const force = !!(opts && opts.force);
      if (!force && !jwtExpiresWithin(session.access_token, AUTH_REFRESH_AHEAD_MS)) return { ok: true, expired: false, refreshed: false };
      if (!session.refresh_token) { auth._setExpired(true); return { ok: false, expired: true, refreshed: false, reason: "no_refresh_token" }; }
      if (auth._deadRefresh === session.refresh_token && auth.sessionExpired) return { ok: false, expired: true, refreshed: false, reason: "refresh_rejected" };
      const r = await auth._refreshShared(session.refresh_token);
      if (r && r.session && r.session.access_token) return { ok: true, expired: false, refreshed: true };
      // Review 9/27 Do first 7: only an explicit rejection (HTTP 400 / 401 / 403 from the token endpoint,
      // authAnswerKind) marks the pair dead and raises the banner - a 5xx / 429 / 408, a thrown fetch or any other
      // answer is a network error: the pair is kept and the next poll / write tries again.
      if (!(r && r.rejected)) return { ok: false, expired: false, refreshed: false, reason: "network" };
      // second review fixes (10/2): a newer pair (a sign-in) or a sign-out landed while the refresh was out - the rejection
      // is about a pair no longer stored: no banner over the new session
      const now = auth.getSession();
      if (!now || now.refresh_token !== session.refresh_token) return { ok: false, expired: false, refreshed: false, reason: "network" };
      auth._deadRefresh = session.refresh_token;
      auth._setExpired(true);
      return { ok: false, expired: true, refreshed: false, reason: "refresh_rejected" };
    } catch (e) {
      console.warn("auth.ensureFresh failed (the stored token is used as is):", e);
      return { ok: false, expired: false, refreshed: false, reason: "error" };
    }
  },

  // Clear session
  _clearSession() {
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(AUTH_REFRESH_KEY);
    } catch(e) { console.warn("Couldn't clear stored session:", e); }
  },

  // No sign-up helper (Prompt 16 A2): accounts are created by invitation from the Supabase
  // dashboard (public sign-ups are off) and the app has no sign-up form.

  // Sign in with email & password. Review 9/27 Do first 7 (updatePassword is the model): a THROWN fetch and a
  // body that is not JSON (an HTML 502 page) resolve to an error object - never a rejection that leaves the
  // card's shared busy state on, never a 2xx without a token taken for a sign-in. Never throws.
  async signIn(email, password) {
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => null)) || {};
      if (!res.ok) {
        // review of Do first 7 (10/2): a 5xx / 408 is the server failing whatever its body says - the card says try again;
        // GoTrue's own words stay for a 4xx and a 429 ("Invalid login credentials", "Request rate limit reached"), and ride
        // along in the try-again wording of a 5xx (second review fixes, 10/2 - authServerDownMessage)
        if (authServerDown(res.status)) return { user: null, error: authServerDownMessage(res.status, data) };
        const why = data.msg || data.error_description || data.message;
        if (why) return { user: null, error: why };
        return { user: null, error: authAnswerKind(res.status) === "network" ? `Couldn't reach the server (HTTP ${res.status}) - try again` : `Sign in failed (HTTP ${res.status})` };
      }
      if (typeof data.access_token !== "string" || !data.user) return { user: null, error: "Sign in failed - the server's answer had no session; try again" };
      auth._saveSession(data);
      return { user: data.user, session: data, error: null };
    } catch (e) {
      console.warn("auth.signIn: network error:", e);
      return { user: null, error: "No connection - try again" };
    }
  },

  // Get current user from token
  // Second review fixes of Do first 7 (10/2): the stored pair can change while a request is out (a Retry's check hanging
  // while another account signs in, ensureFresh refreshing the same account, a sign-out). A rejection then speaks about a
  // pair that is no longer stored: it is never refreshed (the old account's new pair was stored over the newer sign-in -
  // the card showed B while every write carried A's JWT) and never cleared (that removed B's pair). getUser asks once more
  // about the pair stored now ({ again: true }; a second change answers "network", nothing touched; nothing stored -> no user).
  async getUser(opts) {
    const session = auth.getSession();
    if (!session) return { user: null };
    const samePair = () => { const cur = auth.getSession(); return !!cur && cur.access_token === session.access_token && cur.refresh_token === session.refresh_token; };
    const askAgain = () => (opts && opts.again) ? { user: null, error: "network" } : auth.getUser({ again: true });
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) {
        const user = await res.json();
        return { user };
      }
      // Review 9/27 Do first 7: a 5xx / 429 / 408 (any answer but 400 / 401 / 403 - authAnswerKind) is the server
      // failing, not the token: no refresh attempt, nothing cleared - the caller sees error:"network" (the mount
      // card's "Couldn't reach the server" + Retry, the biometric tile's message), exactly like a thrown fetch.
      if (authAnswerKind(res.status) !== "rejected") {
        console.warn(`auth.getUser: HTTP ${res.status} from /auth/v1/user is not a rejection - session kept, try again`);
        return { user: null, error: "network", status: res.status };
      }
      if (!samePair()) return askAgain(); // the pair changed while the request was out (see above)
      // Token rejected. GoTrue may answer 401 OR 403 depending on version/
      // config — attempt a refresh on ANY auth failure when we hold a refresh
      // token, not only on 401. (This project returns 403, which the old
      // 401-only check skipped, silently logging users out on every refresh.)
      if (session.refresh_token) {
        // Shared single flight with ensureFresh (Prompt 16 A3): at a cold open with an
        // expired stored token this path and the first refreshAll would otherwise POST
        // the same refresh token twice. A rejection comes back as { rejected: true }
        // (the pair still stored) and is cleared below, as before.
        const refreshed = await auth._refreshShared(session.refresh_token);
        if (refreshed?.user) return refreshed;
        // The refresh could not be attempted (network, or - Do first 7 - a 5xx / 429 / 408 from the token
        // endpoint): the session is kept and the caller sees error:"network", exactly like the first call.
        // Only an explicit rejection (400 / 401 / 403) falls through to the clear below.
        if (!refreshed?.rejected) return samePair() ? { user: null, error: "network" } : askAgain();
        if (!samePair()) return askAgain(); // a newer pair arrived while the refresh was out - never cleared
      }
      // Refresh wasn't possible or genuinely failed — token is dead.
      auth._clearSession();
      return { user: null };
    } catch (e) {
      // Network error (offline, transient blip). Do NOT clear the session —
      // the token may still be valid. Report no user for now; the next
      // attempt can recover without forcing a fresh login.
      return { user: null, error: "network" };
    }
  },

  // Refresh token. opts.keepOnReject (ensureFresh, Prompt 16 A3): a rejected
  // refresh leaves the stored pair in place - the caller flags the session as
  // expired and every write keeps failing loudly with the dead token; getUser
  // (mount / biometric unlock) keeps clearing it, so the sign-in card follows.
  async _refresh(refreshToken, opts) {
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) {
        // Review 9/27 Do first 7: only 400 / 401 / 403 reject the refresh token; a 5xx / 429 / 408 (or any other
        // status) is the server failing - the pair is kept (no clear, no _deadRefresh, no banner) and retried later.
        if (authAnswerKind(res.status) !== "rejected") {
          console.warn(`auth._refresh: HTTP ${res.status} from the token endpoint is not a rejection - session kept, refresh will be retried`);
          return { user: null, error: "network", status: res.status };
        }
        if (opts && opts.keepOnReject) {
          console.warn(`auth._refresh: refresh token rejected (HTTP ${res.status}) - the stored session is kept and marked expired (sign in again)`);
          return { user: null, rejected: true, status: res.status };
        }
        console.warn(`auth._refresh: refresh token rejected (HTTP ${res.status}) - clearing the stored session`);
        auth._clearSession();
        return { user: null, rejected: true, status: res.status };
      }
      const data = await res.json();
      // a 2xx without a token (a proxy's page that happens to be JSON) is not a new pair and not a rejection either
      if (!data || typeof data.access_token !== "string") {
        console.warn(`auth._refresh: HTTP ${res.status} without an access token - session kept, refresh will be retried`);
        return { user: null, error: "network", status: res.status };
      }
      // Second review fixes (10/2): a sign-in, a link's pair or a sign-out landed while this request was out - its answer
      // belongs to a pair that is no longer stored and is dropped (never stored over the newer pair, never signing a
      // signed-out device back in); "network" to every caller, so nothing else is touched either
      const cur = auth.getSession();
      if (!cur || cur.refresh_token !== refreshToken) {
        console.warn("auth._refresh: the stored session changed while the refresh was out - its answer is dropped, the stored one kept");
        return { user: null, error: "network", stale: true };
      }
      auth._saveSession(data);
      return { user: data.user, session: data };
    } catch(e) {
      // A THROWN fetch is a network error (offline, DNS, a transient blip),
      // not a rejected token. Clearing the session here silently logged
      // people out on a bad connection; keep it and report "network".
      console.warn("auth._refresh: network error - session kept, refresh will be retried:", e);
      return { user: null, error: "network" };
    }
  },

  // Sign out
  async signOut() {
    const session = auth.getSession();
    if (session?.access_token) {
      try {
        const res = await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
          method: "POST",
          headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` },
        });
        if (!res.ok) console.warn(`Server-side logout answered HTTP ${res.status} (session cleared locally anyway):`, (await res.text().catch(() => "")).slice(0, 160));
      } catch(e) { console.warn("Server-side logout failed (session cleared locally anyway):", e); }
    }
    auth._clearSession();
  },

  // Send password reset email
  // The redirect URL is HARDCODED (not built from window.location) because:
  //   1. PWA shortcuts and bookmarks may point to inconsistent paths
  //   2. Some browsers/webviews strip the path segment under redirect
  //   3. Hardcoding ensures reset links always land at the hosted app regardless
  // The hosted app's useEffect detects #type=recovery in the URL hash and
  // switches into "newpassword" mode automatically.
  // NOTE: This URL must ALSO appear in the Supabase dashboard's "Redirect URLs"
  // allow-list (Authentication → URL Configuration). If the allow-list entry
  // doesn't match exactly (including trailing slash), Supabase silently strips
  // redirect_to and falls back to the Site URL default.
  // Review 9/27 Do first 7 (updatePassword is the model): a THROWN fetch resolves to { error: "No connection - try
  // again" } and a non-JSON error body (an HTML 502 page) to an error with the status - the reset card's "Sending"
  // button always comes back. Never throws.
  async resetPassword(email) {
    const redirectUrl = "https://fkhan628.github.io/Silvis-Call-Schedule/";
    const url = `${SUPABASE_URL}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectUrl)}`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          redirect_to: redirectUrl,
          gotrue_meta_security: { captcha_token: "" }
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) || {};
        // a 5xx / 408 says try again whatever the body (review of Do first 7, 10/2), with GoTrue's words when it sent some
        // ("Error sending recovery email" - second review fixes, 10/2)
        if (authServerDown(res.status)) return { error: authServerDownMessage(res.status, data) };
        return { error: data.msg || data.error_description || data.message || (authAnswerKind(res.status) === "network" ? `Couldn't reach the server (HTTP ${res.status}) - try again` : `Reset failed (HTTP ${res.status})`) };
      }
      return { error: null };
    } catch (e) {
      console.warn("auth.resetPassword: network error:", e);
      return { error: "No connection - try again" };
    }
  },

  // Update password (after clicking reset link — user has a valid session)
  async updatePassword(newPassword) {
    const session = auth.getSession();
    if (!session?.access_token) return { error: "No active session" };
    // A THROWN fetch (offline, a blip) resolves to an error object like getUser / _refresh do - the set-password card
    // ends its busy state with a message instead of an unhandled rejection and a stuck button (the review of B7).
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        method: "PUT",
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ password: newPassword }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return { error: data.msg || data.error_description || data.message || `Update failed (HTTP ${res.status})` };
      }
      return { error: null };
    } catch (e) {
      console.warn("auth.updatePassword: network error:", e);
      return { error: "No connection - try again" };
    }
  },

  // ---- Prompt 16 B7: the recovery / invite hash ----
  // Adopts the pair a mail link carried (#access_token=...&type=recovery|invite)
  // ONLY when it belongs to the account already signed in on this device, or when
  // nobody is (a stored pair that turns out dead counts as nobody). A DIFFERENT
  // account's live session is never replaced under it: nothing is stored, and the
  // caller shows who is signed in with a Sign out button, then calls this again
  // after auth.signOut(). The stored session is re-checked through auth.getUser()
  // (which may refresh it, and clears it when it is dead); the link's account is
  // its token's `sub` claim - the same id GoTrue answers as user.id. Returns, and
  // never throws:
  //   { status: "ok", user, email, unverified }
  //       stored; getUser() then ran on the new token - `user` is its answer (null,
  //       unverified true, on a network error: the e-mail then comes from the token's
  //       claim, and the password PUT fails loudly if the token is dead after all)
  //   { status: "conflict", signedIn: { id, email }, linkEmail, unverified }
  //       nothing stored; unverified true when the stored session could not be
  //       re-checked (network) and the two tokens' sub claims decided
  //   { status: "dead" }      the link token was rejected (expired / already used) -
  //       nothing left in storage; the caller shows the expired-link message.
  //       With kept: true the SAME account's live session was on the device and is
  //       untouched (the pair was probed first, see _probeLinkPair) - the caller goes
  //       on to the ordinary session path and shows the message as a toast
  //   { status: "invalid" }   no decodable access token in the pair
  // ok also carries kept: true when the same account's live session stays because the
  // probe hit a network error: the card opens for that account and the password PUT goes
  // out with the live session (the same account) - nothing is replaced on a guess.
  async adoptLinkSession(pair) {
    let accessToken = pair && typeof pair.access_token === "string" ? pair.access_token : null;
    const claims = accessToken ? jwtClaims(accessToken) : null;
    if (!claims || !claims.sub) return { status: "invalid" };
    const linkEmail = typeof claims.email === "string" ? claims.email : null;
    let refreshToken = pair.refresh_token || null;
    try {
      const prev = auth.getSession();
      if (prev && prev.access_token) {
        const cur = await auth.getUser();
        if (cur && cur.user) {
          if (cur.user.id !== claims.sub) return { status: "conflict", signedIn: { id: cur.user.id, email: cur.user.email || null }, linkEmail, unverified: false };
          // the SAME account is live on this device: the link pair is checked BEFORE it replaces anything (the review
          // of B7) - a dead link (expired / already used) leaves the live session in place instead of ending it
          const probe = await auth._probeLinkPair(accessToken, refreshToken);
          if (probe.dead) return { status: "dead", kept: true };
          if (probe.error === "network") return { status: "ok", user: cur.user, email: cur.user.email || linkEmail, unverified: false, kept: true };
          accessToken = probe.pair.access_token; refreshToken = probe.pair.refresh_token; // a rotated pair when the probe had to refresh
        } else if (cur && cur.error === "network") {
          // could not re-check the stored session: never replace it on a guess - the sub claims decide
          const prevClaims = jwtClaims(prev.access_token);
          if (!prevClaims || prevClaims.sub !== claims.sub) return { status: "conflict", signedIn: { id: (prevClaims && prevClaims.sub) || null, email: (prevClaims && typeof prevClaims.email === "string") ? prevClaims.email : null }, linkEmail, unverified: true };
        }
        // else: the stored pair was dead and getUser cleared it - nobody is signed in
      }
      if (!refreshToken) { try { localStorage.removeItem(AUTH_REFRESH_KEY); } catch (e) {} } // a pair without a refresh token must not inherit a stale one
      auth._saveSession({ access_token: accessToken, refresh_token: refreshToken });
      const me = await auth.getUser();
      if (me && me.user) return { status: "ok", user: me.user, email: me.user.email || linkEmail, unverified: false };
      if (me && me.error === "network") return { status: "ok", user: null, email: linkEmail, unverified: true };
      // rejected: getUser cleared the pair - make sure nothing of the link is left behind
      try { const s = auth.getSession(); if (s && s.access_token === accessToken) auth._clearSession(); } catch (e) {}
      return { status: "dead" };
    } catch (e) {
      console.warn("auth.adoptLinkSession failed:", e);
      return { status: "dead" };
    }
  },
  // Checks a link pair against GoTrue WITHOUT touching storage or the session flags: GET /auth/v1/user with the link's
  // bearer and, when that is rejected and the pair carries a refresh token, ONE refresh POST with it (the rotated pair
  // is then the one to store - the old refresh token is consumed). Never throws:
  //   { user, pair } | { dead: true, status } | { error: "network", status? }
  // Review 9/27 Do first 7: "dead" only on 400 / 401 / 403 (authAnswerKind) - a 5xx / 429 / 408 on either request is
  // a network error, so a good invite / reset link is never called dead because GoTrue had a bad moment.
  async _probeLinkPair(accessToken, refreshToken) {
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}` } });
      if (res.ok) return { user: await res.json(), pair: { access_token: accessToken, refresh_token: refreshToken } };
      if (authAnswerKind(res.status) !== "rejected") return { error: "network", status: res.status };
      if (!refreshToken) return { dead: true, status: res.status };
      const r2 = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!r2.ok) return authAnswerKind(r2.status) === "rejected" ? { dead: true, status: r2.status } : { error: "network", status: r2.status };
      const data = await r2.json();
      if (!data || typeof data.access_token !== "string") return { error: "network", status: r2.status }; // a 2xx without a pair is not a rejection (Do first 7, like _refresh)
      return { user: data.user || null, pair: { access_token: data.access_token, refresh_token: data.refresh_token || null } };
    } catch (e) {
      return { error: "network" };
    }
  },

  // Get auth headers for DB queries (user-level RLS)
  getAuthHeaders() {
    const session = auth.getSession();
    if (!session) return dbHeaders;
    return { ...dbHeaders, Authorization: `Bearer ${session.access_token}` };
  },
};

// DB helper that uses auth token for user_profiles table. NO CALLERS in the
// app today (index-source.html reads profiles through fetchProfile /
// loadAllProfilesLoud, which tell "failed" from "empty"). Kept as bones for
// the Davenport parity, but every read now THROWS on a non-2xx: the old
// shape (null / [] on failure) is exactly the silent failure-equals-empty
// contract this codebase must not offer (Prompt 11 hardening).
const dbAuth = {
  async getProfile(userId) {
    const hdrs = auth.getAuthHeaders();
    const res = await fetch(`${SUPABASE_URL}/rest/v1/user_profiles?id=eq.${encodeURIComponent(userId)}&select=*`, { headers: hdrs });
    if (!res.ok) throw new Error(`dbAuth.getProfile failed: HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 160)}`);
    const rows = await res.json();
    return Array.isArray(rows) ? (rows[0] || null) : null;
  },
  async upsertProfile(profile) {
    const hdrs = auth.getAuthHeaders();
    const res = await fetch(`${SUPABASE_URL}/rest/v1/user_profiles`, {
      method: "POST",
      headers: { ...hdrs, Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(profile),
    });
    if (!res.ok) { const t = await res.text().catch(() => ""); console.warn(`dbAuth.upsertProfile failed: HTTP ${res.status}`, t.slice(0, 160)); return { data: null, error: t || `HTTP ${res.status}` }; }
    const data = await res.json();
    return { data: Array.isArray(data) ? (data[0] || null) : data, error: null };
  },
  async getAllProfiles() {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/user_profiles?select=*`, { headers: dbAuthHeaders() });
    if (!res.ok) throw new Error(`dbAuth.getAllProfiles failed: HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 160)}`);
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error("dbAuth.getAllProfiles: unexpected response body (not an array)");
    return rows;
  },
};

/* ═══════════════════════════════════════════════════
   BIOMETRIC AUTH (WebAuthn / Face ID / Touch ID)
   ═══════════════════════════════════════════════════ */
const BIOMETRIC_CRED_KEY = "silvis-biometric-cred";
const BIOMETRIC_USER_KEY = "silvis-biometric-user";

const biometric = {
  // Check if WebAuthn platform authenticator is available (Face ID, Touch ID, fingerprint)
  // Returns { available: bool, reason: string } for diagnostics.
  async isAvailable() {
    try {
      if (!window.PublicKeyCredential) {
        return { available: false, reason: "WebAuthn API not present (PublicKeyCredential is undefined). Likely a non-Safari browser or an in-app webview." };
      }
      if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== "function") {
        return { available: false, reason: "isUserVerifyingPlatformAuthenticatorAvailable is not a function on this browser." };
      }
      const result = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (result) {
        return { available: true, reason: "Platform authenticator detected." };
      }
      return { available: false, reason: "API returned false: no platform authenticator (Face ID / Touch ID) reported as available. On fresh PWA installs this sometimes resolves after a device restart, or by enrolling directly via the Try Anyway button below." };
    } catch(e) {
      return { available: false, reason: `API threw: ${e.name || "Error"} — ${e.message || "(no message)"}` };
    }
  },

  // Check if biometric is already enrolled
  isEnrolled() {
    try { return !!localStorage.getItem(BIOMETRIC_CRED_KEY); } catch(e) { console.warn("biometric.isEnrolled: storage read failed (reads as not enrolled):", e); return false; }
  },

  // Get stored user email for biometric
  getStoredUser() {
    try { return localStorage.getItem(BIOMETRIC_USER_KEY) || null; } catch(e) { console.warn("biometric.getStoredUser: storage read failed:", e); return null; }
  },

  // Register biometric credential (call after successful email/password login)
  async enroll(userId, userEmail) {
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const userIdBytes = new TextEncoder().encode(userId.slice(0, 32));

      const credential = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: "Silvis Call Schedule", id: window.location.hostname },
          user: { id: userIdBytes, name: userEmail, displayName: userEmail.split("@")[0] },
          pubKeyCredParams: [
            { alg: -7, type: "public-key" },   // ES256
            { alg: -257, type: "public-key" },  // RS256
          ],
          authenticatorSelection: {
            authenticatorAttachment: "platform",  // built-in biometric only
            userVerification: "required",         // require Face ID / Touch ID
            residentKey: "preferred",
          },
          timeout: 60000,
        }
      });

      if (credential) {
        // Store credential ID for future authentication
        const credIdArray = Array.from(new Uint8Array(credential.rawId));
        localStorage.setItem(BIOMETRIC_CRED_KEY, JSON.stringify(credIdArray));
        localStorage.setItem(BIOMETRIC_USER_KEY, userEmail);
        return { success: true };
      }
      return { success: false, error: "No credential created" };
    } catch(e) {
      return { success: false, error: e.name === "NotAllowedError" ? "Biometric enrollment was cancelled" : e.message };
    }
  },

  // Authenticate with biometric (call on app open)
  async authenticate() {
    try {
      const credIdJson = localStorage.getItem(BIOMETRIC_CRED_KEY);
      if (!credIdJson) return { success: false, error: "No biometric enrolled" };

      const credIdArray = JSON.parse(credIdJson);
      const credId = new Uint8Array(credIdArray).buffer;
      const challenge = crypto.getRandomValues(new Uint8Array(32));

      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [{ id: credId, type: "public-key", transports: ["internal"] }],
          userVerification: "required",
          timeout: 60000,
        }
      });

      return assertion ? { success: true } : { success: false, error: "Authentication failed" };
    } catch(e) {
      return { success: false, error: e.name === "NotAllowedError" ? "Biometric authentication was cancelled" : e.message };
    }
  },

  // Remove biometric enrollment
  unenroll() {
    try {
      localStorage.removeItem(BIOMETRIC_CRED_KEY);
      localStorage.removeItem(BIOMETRIC_USER_KEY);
    } catch(e) { console.warn("Couldn't remove biometric enrollment keys:", e); }
  },
};
