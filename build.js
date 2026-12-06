#!/usr/bin/env node
/*
 * DSG Call Schedule — build step (committed; run by CI and reproducible locally).
 *
 * Transpiles the single <script type="text/babel"> block in index-source.html
 * into plain React.createElement JS and writes index.html. Everything else in
 * the HTML is copied byte-for-byte.
 *
 * Hard rules (these are the ones that have broken the app before):
 *   - Classic JSX runtime (global React UMD). NOT automatic react/jsx-runtime.
 *   - development:false (no __self/__source debug props).
 *   - preset-env targeting Safari 11.
 *   - The transpiled body must contain ZERO injected `import` statements.
 *   - No automatic-runtime artifacts (jsx-runtime / _jsx).
 * If any gate fails, the build exits non-zero and writes nothing — so a bad
 * build can never be deployed.
 *
 * Usage: node build.js [sourceFile] [outFile] [--local-csp]
 *        defaults: index-source.html -> index.html
 *        --local-csp (or CSP_LOCAL=1): a build for a local serve only (npm run smoke) - see Gate 3
 */
const fs = require("fs");
const babel = require("@babel/core");

// ── S2 (12/6, SEC 1410 #6; the plan SIL 1654): the plain-JS modules ride INSIDE the built page, without comments ──
// Measured on a throttled phone (1.6 Mbps, 150 ms per request, CPU x4): the page's scripts arrive one after another,
// so every file costs a round trip on top of its bytes, and the modules' comments are 40-55% of their gzipped bytes -
// the calendar showed in 6.1 s; with these six inline and comment-free (and generator.js / importer.js left for the
// scheduler, index-source.html loadScriptOnce) in 3.7 s. The loader's vendor files stay document.write'd <script src>
// (upstream minified bytes, vendor/README.md); every other loader entry must be one of INLINE_MODULES, and is cut from
// the loader and written as an inline <script> right after it, in the loader's order. The sources never change: the
// tests read them, the Generate worker importScripts them by URL, and a page built before S2 (cached on a device)
// still loads them from Pages.
const INLINE_MODULES = ["config.js", "helpers.js", "rules.js", "east-feed.js", "app-styles.js", "call-totals.js"];
const ON_DEMAND_MODULES = ["generator.js", "importer.js"]; // never in the loader, never inlined (loadScriptOnce)
// A module's text with every comment cut out by its parser range - the ONLY change: each comment becomes one space, or
// one newline when it spanned lines, so no two tokens join and no line break automatic semicolon insertion relies on is
// lost. A string, template or regex that holds "//" or "/*" is no comment to the parser, so it is untouched.
function stripComments(src, name) {
  const ast = babel.parseSync(src, { babelrc: false, configFile: false, sourceType: "script" });
  const comments = (ast.comments || []).slice().sort((a, b) => a.start - b.start);
  let out = "", at = 0;
  for (const c of comments) {
    if (c.start < at) throw new Error(name + ": overlapping comment ranges at " + c.start);
    out += src.slice(at, c.start) + (/[\n\r\u2028\u2029]/.test(src.slice(c.start, c.end)) ? "\n" : " ");
    at = c.end;
  }
  return out + src.slice(at);
}
// A script element ends at the first "</script" and treats "<!--" specially, whatever the JS around them means. A
// "</script" inside a string or an untagged template's text is written "<\/script" - the same value; anywhere else
// (a tagged template's raw text would change) it fails the build, and so does any "<!--".
function scriptSafe(code, name) {
  if (/<!--/.test(code)) throw new Error(name + ": holds `<!--`, which an inline <script> cannot carry safely");
  const ast = babel.parseSync(code, { babelrc: false, configFile: false, sourceType: "script" });
  const safe = [];
  const walk = (node, parent) => {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "StringLiteral") safe.push([node.start, node.end]);
    if (node.type === "TemplateLiteral" && !(parent && parent.type === "TaggedTemplateExpression")) node.quasis.forEach((q) => safe.push([q.start, q.end]));
    for (const k of Object.keys(node)) {
      if (k === "loc" || k === "extra" || k === "leadingComments" || k === "trailingComments" || k === "innerComments") continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach((c) => walk(c, node)); else if (v && typeof v.type === "string") walk(v, node);
    }
  };
  walk(ast.program, null);
  const re = /<\/script/gi;
  let m, out = "", at = 0;
  while ((m = re.exec(code))) {
    const i = m.index;
    if (!safe.some(([s, e]) => i >= s && i + m[0].length <= e)) throw new Error(name + ": `" + m[0] + "` outside a string or an untagged template's text (offset " + i + ")");
    out += code.slice(at, i) + "<\\/" + code.slice(i + 2, i + m[0].length);
    at = i + m[0].length;
  }
  return out + code.slice(at);
}
// The inline text build.js writes for one module (the tests rebuild it with this same function and compare).
const inlineModuleText = (src, name) => scriptSafe(stripComments(src, name), name);
if (require.main !== module) {
  module.exports = { INLINE_MODULES, ON_DEMAND_MODULES, stripComments, scriptSafe, inlineModuleText };
  return;
}

const ARGS = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const FLAGS = process.argv.slice(2).filter((a) => a.startsWith("--"));
const SRC = ARGS[0] || "index-source.html";
const OUT = ARGS[1] || "index.html";

// ── Mojibake gate ───────────────────────────────────────────────────────
// Twice now a PowerShell 5.1 text round-trip has double-encoded a source
// file's UTF-8 (em-dashes/checkmarks corrupted). A blanket non-ASCII check
// can't work — this source legitimately carries thousands of non-ASCII
// characters (em-dashes, box-drawing rules, arrows, emoji) — but the three
// corruption signatures below never occur here legitimately. The needles
// are built from code points so this file never contains them literally
// and can be scanned like everything else.
const seq = (...cps) => String.fromCharCode(...cps);
const MOJIBAKE = [
  ["a-circumflex + euro (U+00E2 U+20AC)", seq(0xE2, 0x20AC)],   // UTF-8 punctuation read as cp1252
  ["replacement-char triplet (U+00EF U+00BF U+00BD)", seq(0xEF, 0xBF, 0xBD)],
  ["A-circumflex + space (U+00C2 U+0020)", seq(0xC2, 0x20)],    // NBSP second-byte artifact
];
// Sweep EVERY tracked text file (git ls-files minus binary extensions), not
// an allowlist: with a list, a newly tracked file isn't covered until someone
// remembers to add its name; with the sweep it's covered the moment it's
// committed. Fail-closed — if enumeration fails, an empty scan must not pass
// silently as "no mojibake".
const SCAN = (() => {
  try {
    const out = require("child_process").execSync("git ls-files", { encoding: "utf8" });
    const BINARY = /\.(png|jpg|jpeg|gif|ico|webp|svg|woff2?|ttf|eot|otf|pdf|zip|mp3|mp4)$/i;
    const files = out.split("\n").map(s => s.trim()).filter(Boolean).filter(f => !BINARY.test(f));
    if (files.length === 0) throw new Error("git ls-files returned no files");
    return files;
  } catch (e) {
    console.error("FAIL: mojibake sweep could not enumerate tracked files: " + (e && e.message ? e.message : e));
    process.exit(1);
  }
})();
{
  const hits = [];
  for (const f of SCAN) {
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, "utf8");
    for (const [label, needle] of MOJIBAKE) {
      let idx = text.indexOf(needle);
      while (idx !== -1) {
        const line = text.slice(0, idx).split("\n").length;
        hits.push(`${f}:${line} — ${label}`);
        idx = text.indexOf(needle, idx + 1);
      }
    }
  }
  if (hits.length) {
    console.error("FAIL: mojibake byte sequences in tracked source (a text round-trip corrupted UTF-8):");
    hits.forEach(h => console.error("  " + h));
    console.error("Restore the affected file(s) from git and redo the edit with a UTF-8-safe tool.");
    process.exit(1);
  }
}

const html = fs.readFileSync(SRC, "utf8");

// Locate the babel block (tolerant of attribute spacing).
const OPEN = /<script\s+type=["']text\/babel["']\s*>/i;
const openMatch = html.match(OPEN);
if (!openMatch) {
  console.error('FAIL: no <script type="text/babel"> block found in ' + SRC);
  process.exit(1);
}
const openTag = openMatch[0];
const openIdx = openMatch.index;
const bodyStart = openIdx + openTag.length;
const closeIdx = html.indexOf("</script>", bodyStart);
if (closeIdx === -1) {
  console.error("FAIL: babel block has no closing </script>");
  process.exit(1);
}

const before = html.slice(0, openIdx);
const jsx = html.slice(bodyStart, closeIdx);
const after = html.slice(closeIdx + "</script>".length);

if (OPEN.test(after)) {
  console.error("FAIL: more than one text/babel block — build assumes exactly one.");
  process.exit(1);
}

let result;
try {
  result = babel.transformSync(jsx, {
    babelrc: false,
    configFile: false,
    compact: false,
    comments: false,
    presets: [
      ["@babel/preset-env", { targets: { safari: "11" }, modules: false }],
      ["@babel/preset-react", { runtime: "classic", development: false }],
    ],
  });
} catch (e) {
  console.error("FAIL: Babel transform threw:\n" + (e && e.message ? e.message : e));
  process.exit(1);
}

const code = result.code;
const fail = (m) => { console.error("FAIL: " + m); process.exit(1); };

// Gate 1: no injected imports in the transpiled body.
const importLines = code.split("\n").filter((l) => /^\s*import[\s{]/.test(l));
if (importLines.length) fail("transpiled body contains import statements:\n" + importLines.join("\n"));

// Gate 2: classic runtime actually used; no automatic-runtime artifacts.
if (!code.includes("React.createElement")) fail("no React.createElement in output — JSX did not transpile.");
if (code.includes("react/jsx-runtime") || code.includes("_jsxRuntime") || /\b_jsx\b/.test(code)) {
  fail("automatic runtime artifacts present (jsx-runtime/_jsx).");
}

let out = before + '<script type="text/javascript">\n' + code + "\n  </script>" + after;

// S2 (see INLINE_MODULES above): the loader keeps its vendor files; its modules become inline <script> blocks right
// after it, in its order, comment-free and script-safe. A loader that names anything else - a module this build does
// not know, or an on-demand one - fails the build, so a new module is a deliberate change here and in the tests.
const LOADER_RE = /\[('[^\]]+')\]\.forEach\(function\(f\) \{\s*document\.write\('<script src="'\+f\+'\?v='\+_v\+'"><\\\/script>'\);\s*\}\);/;
const loaderMatch = out.match(LOADER_RE);
if (!loaderMatch || out.split(loaderMatch[0]).length !== 2) fail("the module loader ([...].forEach(... document.write('<script src=...') ...)) was not found exactly once");
const loaderList = loaderMatch[1].split(",").map((s) => s.trim().replace(/^'|'$/g, ""));
const vendorList = loaderList.filter((f) => f.startsWith("vendor/")), moduleList = loaderList.filter((f) => !f.startsWith("vendor/"));
if (loaderList.slice(0, vendorList.length).join() !== vendorList.join()) fail("the loader's vendor files must come first (React, ReactDOM, supabase.js before config.js): " + loaderList.join(", "));
if (moduleList.join() !== INLINE_MODULES.join()) fail("the loader's modules must be exactly INLINE_MODULES, in order (" + INLINE_MODULES.join(", ") + "); found " + moduleList.join(", ") + " - a module added or moved is a deliberate change here and in test/ci.test.js");
const inlineBlocks = moduleList.map((f) => {
  let text;
  try { text = inlineModuleText(fs.readFileSync(f, "utf8"), f); } catch (e) { fail("could not inline " + f + ": " + (e && e.message ? e.message : e)); }
  return { f, text, bytes: fs.statSync(f).size };
});
{
  const at = out.indexOf(loaderMatch[0]);
  const closeAt = out.indexOf("</script>", at);
  if (closeAt < 0) fail("the loader's <script> has no closing tag");
  const loaderNow = loaderMatch[0].replace(loaderMatch[1], vendorList.map((f) => "'" + f + "'").join(","));
  const blocks = inlineBlocks.map((b) => "\n  <script>\n" + b.text + "\n  </script>").join("");
  out = out.slice(0, at) + loaderNow + out.slice(at + loaderMatch[0].length, closeAt + "</script>".length) + blocks + out.slice(closeAt + "</script>".length);
}

// Gate 3 (Prompt 16 B8): the Content-Security-Policy meta. script-src is a hash
// list - the sha256 of every inline <script> this page carries (the APP_VERSION
// script, the module loader, the six inline modules since S2, the transpiled app) replaces the
// __CSP_SCRIPT_HASHES__ token in the source's meta, so no 'unsafe-inline' is
// needed and an injected inline script is refused by the browser. A hash is
// taken over the exact text between the tags (what the browser hashes), so it
// is computed on the OUTPUT, after the transpile. The count is pinned: a new
// inline script is a deliberate change (add it here and in test/ci.test.js).
// No remote script may remain: the three libraries are vendored (vendor/README.md).
const CSP_TOKEN = "__CSP_SCRIPT_HASHES__";
const INLINE_SCRIPTS_EXPECTED = 3 + INLINE_MODULES.length; // APP_VERSION, the loader, the app + the S2 modules (9)
const cspMetaRe = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/;
if (!cspMetaRe.test(out)) fail("no <meta http-equiv=\"Content-Security-Policy\"> in " + SRC);
if (out.split(CSP_TOKEN).length !== 2) fail("the CSP meta must carry the " + CSP_TOKEN + " token exactly once (found " + (out.split(CSP_TOKEN).length - 1) + ")");
const scriptTags = Array.from(out.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g));
const remote = scriptTags.filter((m) => /\bsrc\s*=\s*["']https?:\/\//i.test(m[1]));
if (remote.length) fail("remote <script src> in the page (libraries are vendored under vendor/):\n" + remote.map((m) => m[0].slice(0, 120)).join("\n"));
const inlineBodies = scriptTags.filter((m) => !/\bsrc\s*=/.test(m[1])).map((m) => m[2]);
if (inlineBodies.length !== INLINE_SCRIPTS_EXPECTED) fail("expected exactly " + INLINE_SCRIPTS_EXPECTED + " inline <script> blocks (APP_VERSION, loader, the " + INLINE_MODULES.length + " modules, app), found " + inlineBodies.length);
const hashes = inlineBodies.map((s) => "'sha256-" + require("crypto").createHash("sha256").update(s, "utf8").digest("base64") + "'");
out = out.replace(CSP_TOKEN, hashes.join(" "));
if (out.includes(CSP_TOKEN)) fail("the CSP token survived the replacement");
// R3 (12/6, Davenport's release F model - DAV 2257, SEC; Faraz's go 12/5 23:04 and his "CSP narrowing" pick at 23:30): scripts
// and workers from THIS APP'S FOLDER, not 'self'. 'self' is the whole fkhan628.github.io origin, which also serves Faraz's
// other Pages sites (/Call-Schedule-App/ and any other repo's), so a script there could run here. A source with a path matches
// only under it, case-sensitively as Pages serves it (only /Silvis-Call-Schedule/ answers; other cases are 404). The worker is
// the app's own sw.js, in the folder. The source's meta keeps 'self' (a local serve, http://127.0.0.1:..., is not that folder):
// a build for a local serve - `node build.js --local-csp`, what `npm run smoke` runs - keeps it; CI never passes the flag, and
// index.html is CI's (git restore it before a commit).
const APP_HOME = "https://fkhan628.github.io/Silvis-Call-Schedule/";
const CSP_LOCAL = FLAGS.includes("--local-csp") || process.env.CSP_LOCAL === "1";
const unknownFlags = FLAGS.filter((f) => f !== "--local-csp");
if (unknownFlags.length) fail("unknown build flag(s): " + unknownFlags.join(" ") + " (the one flag is --local-csp)");
if (!CSP_LOCAL) {
  const csp0 = (out.match(cspMetaRe) || [])[1] || "";
  const csp1 = csp0.split(";").map((d) => d.replace(/^(\s*(?:script|worker)-src) 'self'(?= |$)/, "$1 " + APP_HOME)).join(";");
  if (csp1 === csp0) fail("could not name the app folder in script-src / worker-src (no `'self'` right after either directive in the meta)");
  out = out.replace(cspMetaRe, () => '<meta http-equiv="Content-Security-Policy" content="' + csp1 + '">');
}
const emittedCsp = (out.match(cspMetaRe) || [])[1] || "";
const SCRIPT_FROM = CSP_LOCAL ? "'self'" : APP_HOME;
if (!new RegExp("(^|;)\\s*script-src " + SCRIPT_FROM.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&") + " 'sha256-").test(emittedCsp)) fail("the emitted script-src does not read `" + SCRIPT_FROM + " 'sha256-...'`: " + emittedCsp.slice(0, 200));
if (!CSP_LOCAL && /(^|;)\s*(script|worker)-src[^;]*'self'/.test(emittedCsp)) fail("script-src / worker-src must name this app's folder, not 'self' (the whole origin)");
if (!CSP_LOCAL && !new RegExp("(^|;)\\s*worker-src " + APP_HOME.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&") + "( |;|$)").test(emittedCsp)) fail("worker-src must name this app's folder (its sw.js)");
if (/'unsafe-inline'[^;]*$/.test(emittedCsp.split(";").find((d) => /^\s*script-src/.test(d)) || "")) fail("script-src must not carry 'unsafe-inline'");

fs.writeFileSync(OUT, out, "utf8");

const ver = (html.match(/var APP_VERSION = "([^"]+)"/) || [])[1] || "unknown";
const ceCount = (code.match(/React\.createElement/g) || []).length;
console.log("OK  build complete");
console.log("    APP_VERSION         : " + ver);
console.log("    createElement calls : " + ceCount);
console.log("    injected imports    : 0");
console.log("    inline modules      : " + inlineBlocks.length + " comment-free (" + inlineBlocks.map((b) => b.f + " " + Math.round(b.bytes / 1024) + "->" + Math.round(Buffer.byteLength(b.text) / 1024) + " KB").join(", ") + ")");
console.log("    inline script hashes: " + hashes.length + " (" + hashes.map((h) => h.slice(8, 20) + "...").join(", ") + ")");
console.log("    CSP scripts from    : " + (CSP_LOCAL ? "'self' - LOCAL SERVE BUILD (--local-csp): never commit or deploy this index.html" : APP_HOME + " (a local serve needs --local-csp)"));
console.log("    " + SRC + " -> " + OUT + "  (" + out.length.toLocaleString() + " bytes)");
