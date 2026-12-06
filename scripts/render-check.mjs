// Silvis Call Schedule - the render check (12/6: SEC 1410 #2, DAV 1358's C1 - the Silvis half; SEC 1446's GO).
//
// Does the page CI just built render? The built index.html - the production CSP: scripts only from the app's folder
// and the inline hashes, no --local-csp, no local server - is loaded at its REAL URL in headless Chromium, and every
// request is answered here:
//   - https://fkhan628.github.io/Silvis-Call-Schedule/** from the working tree (index.html as built, the modules,
//     vendor/, version.json, the manifest, the icons; the ?v= query dropped);
//   - the database host from fixtures built at run time: call_schedule_data `main` is the blob importer.importPlan()
//     builds from docs/silvis-seed.json, schedule_days holds synthetic rows for today +-14 days (Central) naming roster
//     ids only, client_versions `main` has no minimum, every other read answers [] (and is listed);
//   - the Realtime WebSocket is closed (the page falls back to its poll), every other host is aborted (and listed),
//     service workers are blocked - nothing reaches a live host.
// `?public=1` at a phone size and a desktop size. A run fails on a page error, a CSP violation (a listener set before
// any script), the ErrorBoundary's "Something went wrong", no "On call now" card naming a fixture surgeon, or no #root
// content within 20 s. One retry, then exit 1 with every cause printed - and in build.yml nothing is pushed, so Pages
// never deploys a page that did not render.
//
// --self-test (SEC 1446, ask 2): plants each failure the check exists for, in memory, and expects each to fail for its
// own reason - a top-level throw in the app block (the 2026.09.24a TDZ class; the CSP hashes recomputed, as build.js
// would), an inline script without its hash, a render error that trips the ErrorBoundary (hashes recomputed), and the
// fixtures without the "On call now" names - plus the unplanted page as the control. Exit 1 if a plant passes.
//
// Run: node scripts/render-check.mjs [--self-test]   (Playwright from the devDependency, or PLAYWRIGHT_DIR as the smoke
// takes it; Chromium from `npx --no-install playwright install chromium`)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { chromium } = process.env.PLAYWRIGHT_DIR ? require(path.join(process.env.PLAYWRIGHT_DIR, "playwright")) : require("playwright");

const APP = "https://fkhan628.github.io/Silvis-Call-Schedule/";
const APP_PATH = new URL(APP).pathname;
const DB_HOST = "bzhsroegtagqhutbnsrp.supabase.co";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".css": "text/css", ".svg": "image/svg+xml" };
const SELF_TEST = process.argv.includes("--self-test");

// ---- the fixtures ----
const importer = require(path.join(ROOT, "importer.js"));
const seed = JSON.parse(fs.readFileSync(path.join(ROOT, "docs", "silvis-seed.json"), "utf8"));
const plan = importer.importPlan(seed, {});
const BLOB = plan && plan.blob;
const ROSTER = ((BLOB && BLOB.roster) || []).filter((r) => r && r.id && r.name && r.active !== false);
if (ROSTER.length < 2) { console.error("render-check: importer.importPlan() gave no roster (its shape changed?) - plan keys: " + Object.keys(plan || {}).join(", ")); process.exit(1); }
const NAMES = ROSTER.map((r) => r.name);
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const STAMP = new Date().toISOString();
const DAYS = [];
for (let i = -14; i <= 14; i++) {
  const k = (i + 14) % ROSTER.length;
  DAYS.push({ day: addDays(TODAY, i), primary_id: ROSTER[k].id, backup_id: ROSTER[(k + 1) % ROSTER.length].id, primary_locked: false, backup_locked: false, source: "manual", external_cover: null, note: null, version: 1, updated_at: STAMP });
}
const answersFor = (plant) => ({
  client_versions: () => [{ id: "main", min_version: null, message: null }],
  call_schedule_data: () => [{ id: "main", data: BLOB, updated_at: STAMP }],
  schedule_days: () => (plant === "no-names" ? [] : DAYS),
});

// ---- the built page, and the plants (in memory; the working tree is never written) ----
const BUILT = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const inlineScripts = (html) => Array.from(html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)).filter((m) => !/\bsrc\s*=/.test(m[1])).map((m) => m[2]);
const sha = (s) => "sha256-" + crypto.createHash("sha256").update(s, "utf8").digest("base64");
// what build.js does after a source change: every inline script's hash in the CSP follows its new text
const rehash = (before, after) => {
  const a = inlineScripts(before), b = inlineScripts(after);
  if (a.length !== b.length) throw new Error("rehash: the plant changed the number of inline scripts");
  let out = after;
  a.forEach((s, i) => { if (s !== b[i]) { const h = sha(s); if (out.split(h).length !== 2) throw new Error("rehash: the CSP does not carry inline script " + i + "'s hash once"); out = out.split(h).join(sha(b[i])); } });
  return out;
};
const appBlockAt = (html) => { const s = inlineScripts(html), i = s.findIndex((x) => x.includes("React.createElement")); if (i < 0) throw new Error("plant: no app block (React.createElement) among the inline scripts"); return s[i]; };
const PLANTS = {
  // the 2026.09.24a class: a top-level ReferenceError (a let read before its declaration) in the transpiled app block
  "top-level throw": (html) => { const blk = appBlockAt(html); return rehash(html, html.split(blk).join("void __rcPlant; let __rcPlant = 1;\n" + blk)); },
  // an inline script the build did not hash
  // (S2, 12/6: the inline helpers.js carries the printable page's own "</body>" in a template, so the page's is the LAST one)
  "unhashed inline script": (html) => { const i = html.lastIndexOf("</body>"); if (i < 0 || !/^<\/body>\s*<\/html>\s*$/.test(html.slice(i))) throw new Error("plant: the page does not end with </body></html>"); return html.slice(0, i) + "<script>window.__rcPlant = 1;</script>" + html.slice(i); },
  // a render error inside the app: the ErrorBoundary takes the page
  "render error (ErrorBoundary)": (html) => { const blk = appBlockAt(html), a = "\"On call now\""; if (blk.split(a).length < 2) throw new Error("plant: no \"On call now\" literal in the app block"); const i = blk.indexOf(a); return rehash(html, html.split(blk).join(blk.slice(0, i) + "(function () { throw new Error(\"render-check plant\"); })()" + blk.slice(i + a.length))); },
};
// the reason each plant must fail for (the check's dimension it proves)
const PLANT_REASON = { "top-level throw": /page error|no #root content/, "unhashed inline script": /CSP violation/, "render error (ErrorBoundary)": /ErrorBoundary/, "no-names": /names no fixture surgeon/ };

async function run(viewport, mobile, plant) {
  const out = { pageErrors: [], csp: [], dbAnswered: [], aborted: [], problems: [], ver: null };
  const html = plant && PLANTS[plant] ? PLANTS[plant](BUILT) : BUILT;
  const answers = answersFor(plant);
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block" });
    await ctx.addInitScript(() => {
      window.__cspViolations = []; window.__rcErrors = 0;
      document.addEventListener("securitypolicyviolation", (e) => { window.__cspViolations.push(e.violatedDirective + " " + (e.blockedURI || "")); });
      window.addEventListener("error", () => { window.__rcErrors++; }); // an uncaught error ends the wait below at once (the page error is read from Playwright)
    });
    await ctx.routeWebSocket(/.*/, (ws) => { ws.close(); });
    await ctx.route("**/*", async (route) => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin + url.pathname === APP || (url.origin === new URL(APP).origin && url.pathname.startsWith(APP_PATH))) {
        let rel = decodeURIComponent(url.pathname.slice(APP_PATH.length));
        if (!rel || rel.endsWith("/")) rel += "index.html";
        if (rel === "index.html") return route.fulfill({ status: 200, contentType: MIME[".html"], body: html });
        const file = path.join(ROOT, rel);
        if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "not found" });
        return route.fulfill({ status: 200, contentType: MIME[path.extname(file)] || "application/octet-stream", body: fs.readFileSync(file) });
      }
      if (url.hostname === DB_HOST) {
        const json = (status, body) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS" }, body: JSON.stringify(body) });
        if (req.method() === "OPTIONS") return json(200, {});
        const m = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
        if (m && req.method() === "GET" && answers[m[1]]) return json(200, answers[m[1]]());
        out.dbAnswered.push(req.method() + " " + url.pathname);
        return json(200, []);
      }
      out.aborted.push(url.host + url.pathname);
      return route.abort("blockedbyclient");
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => out.pageErrors.push(String((e && e.message) || e).slice(0, 200)));
    await page.goto(APP + "?public=1", { waitUntil: "domcontentloaded", timeout: 30000 });
    // the wait ends when the calendar shows "On call now" - or at once on an uncaught error or the ErrorBoundary (each is a
    // failure, read below), so a broken page fails in seconds, not at the 20 s limit
    let rendered = false;
    try { rendered = await (await page.waitForFunction(() => { const r = document.getElementById("root"), t = document.body ? document.body.innerText : ""; const ok = !!r && r.childElementCount > 0 && /On call now/.test(t); return ok ? "ok" : (window.__rcErrors > 0 || /Something went wrong/.test(t)) ? "broken" : false; }, null, { timeout: 20000 })).jsonValue() === "ok"; }
    catch (e) { /* the 20 s limit */ }
    if (!rendered) out.problems.push("no #root content with 'On call now' (20 s limit, or a page error / the ErrorBoundary first)");
    await page.waitForTimeout(3000);
    const st = await page.evaluate(() => ({ text: document.body ? document.body.innerText : "", csp: window.__cspViolations || [], ver: window.APP_VERSION || null }));
    out.csp = st.csp; out.ver = st.ver;
    if (/Something went wrong/.test(st.text)) out.problems.push("the ErrorBoundary is showing");
    const card = (st.text.split("On call now")[1] || "").slice(0, 300);
    if (!NAMES.some((n) => card.includes(n))) out.problems.push("the On call now card names no fixture surgeon: " + JSON.stringify(card.slice(0, 120)));
    if (out.pageErrors.length) out.problems.push(out.pageErrors.length + " page error(s): " + out.pageErrors.join(" | "));
    if (out.csp.length) out.problems.push(out.csp.length + " CSP violation(s): " + out.csp.join(" | "));
    await ctx.close();
  } finally { await browser.close(); }
  return out;
}

const VIEWS = [["phone", { width: 390, height: 844 }, true], ["desktop", { width: 1280, height: 800 }, false]];
const extra = (r) => (r.dbAnswered.length ? " | database requests answered []: " + Array.from(new Set(r.dbAnswered)).join(", ") : "") + (r.aborted.length ? " | other hosts aborted: " + Array.from(new Set(r.aborted)).join(", ") : "");

if (SELF_TEST) {
  let bad = 0;
  const control = await run(VIEWS[0][1], true, null);
  if (control.problems.length) { bad++; console.log("render-check self-test: the CONTROL (the page as built) fails - " + control.problems.join("; ")); }
  else console.log("render-check self-test: control ok (" + control.ver + ")");
  for (const plant of [...Object.keys(PLANTS), "no-names"]) {
    const r = await run(VIEWS[0][1], true, plant);
    const why = r.problems.join("; ");
    if (!r.problems.length) { bad++; console.log("render-check self-test: plant '" + plant + "' PASSED the check - the check does not bite"); }
    else if (!PLANT_REASON[plant].test(why)) { bad++; console.log("render-check self-test: plant '" + plant + "' failed, but not for its own reason (" + PLANT_REASON[plant] + "): " + why); }
    else console.log("render-check self-test: plant '" + plant + "' caught - " + why.slice(0, 200));
  }
  if (bad) { console.error("render-check self-test: FAILED (" + bad + ")"); process.exit(1); }
  console.log("render-check self-test: every plant caught for its own reason");
  process.exit(0);
}

let failed = false;
for (const [label, vp, mobile] of VIEWS) {
  let r = await run(vp, mobile, null);
  if (r.problems.length) { console.log("render-check " + label + ": retrying once - " + r.problems.join("; ")); r = await run(vp, mobile, null); }
  console.log("render-check " + label + " (" + r.ver + "): " + (r.problems.length ? "FAIL - " + r.problems.join("; ") : "ok") + extra(r));
  if (r.problems.length) failed = true;
}
if (failed) { console.error("render-check: FAILED - the page this run built does not render as it must; nothing is pushed"); process.exit(1); }
console.log("render-check: ok - the built page renders at its real URL under the production CSP, fixtures only");
