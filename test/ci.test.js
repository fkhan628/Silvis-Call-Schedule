// CI + gate hygiene pins (plain Node asserts, no framework, no network).
//
// Why this file exists: a push to main is a live deploy, and the workflow in
// .github/workflows/build.yml only runs when a changed path matches its
// `paths:` filter and only runs the suites it lists as steps. Since review
// 2026-09-27 Do first 10 that filter is the deploy's RUNTIME inputs only (a
// test-, seed- or docs-only push is no deploy and no APP_VERSION bump), and
// .github/workflows/test.yml runs the whole chain on every push and PR. This
// file keeps package.json's chain and build.yml's steps aligned (the deploy
// keeps its own gate), pins the filter to exactly the runtime inputs (every
// file the page loads and the build reads is in it; every tracked file outside
// it is a known non-runtime path), pins test.yml (section 2b), pins the rest
// of build.yml's `on:` block (section 2c: push to main + the paths list, the
// manual run, no other trigger), pins the
// offline switch on the exports step, pins the overridable wall-clock gates
// (test/rules.test.js, test/generator-regression.js, test/water-fill.test.js, test/holidays.test.js, test/painting.test.js,
// test/derived-weeks.test.js),
// and pins the docs statements that the 2026-09-23 whole-branch review found
// stale.
//
// Section 5 (docs) is deliberately part of the deploy gate but pinned only on
// what must STAY true (a stale "nothing deployed" / "not yet applied" claim
// may never come back; the secret is never pasted into a cron command) - not
// on dates or version numbers, so a later legitimate rewording (a redeploy
// line, a new version) cannot block index.html from being rebuilt.
//
// Run: node test/ci.test.js   (exit 1 after a failing section; every failure in
// that section is printed first so one run names the whole fix).
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

let N = 0;
const failures = [];
function ok(cond, msg) { N++; if (!cond) failures.push(msg); }
function flush(section) {
  if (failures.length) {
    failures.forEach(f => console.error("FAIL [" + section + "]: " + f));
    process.exit(1);
    failures.length = 0; // only reached when process.exit is stubbed for a full listing
  }
}

// ---- 1. the three lists ---------------------------------------------------
const pkg = JSON.parse(read("package.json"));
const chain = String(pkg.scripts.test).split("&&").map(s => s.trim()).map(s => {
  const m = s.match(/^node\s+(\S+)$/);
  if (!m) { failures.push("package.json test chain entry is not `node <file>`: " + s); return null; }
  return m[1].replace(/\\/g, "/");
}).filter(Boolean);
flush("package.json test chain");
ok(chain.length >= 11, "test chain lists " + chain.length + " suites; expected at least the eleven of 2026-09-23");

const yml = read(".github/workflows/build.yml");

// paths filter: the `- "..."` entries under `paths:`. Walk the lines after it
// and stop at the first non-blank, non-comment line indented no deeper than
// `paths:` itself (a regex anchored on "same indent" skipped past the top-level
// keys and read 49 lines into the job definition - review 2026-09-23). Comment
// lines are skipped at any indentation: YAML ignores them wherever they sit, so a
// column-0 comment inside the list must not end the walk (merge review 10/2).
function pathsBlockOf(y) {
  const L = y.split("\n");
  const i = L.findIndex(l => /^\s*paths:\s*$/.test(l));
  if (i < 0) return "";
  const ind = L[i].match(/^\s*/)[0].length;
  const out = [];
  for (let k = i + 1; k < L.length; k++) {
    const l = L[k];
    if (!l.trim() || /^\s*#/.test(l)) continue;
    if (l.match(/^\s*/)[0].length <= ind) break;
    out.push(l);
  }
  return out.join("\n");
}
const PATHS_ENTRY = /^\s*-\s*"([^"]+)"\s*(#.*)?$/;
const pathsBlock = pathsBlockOf(yml);
const filter = pathsBlock.split("\n").map(l => (l.match(PATHS_ENTRY) || [])[1]).filter(Boolean);
ok(filter.length > 0, "could not parse the `paths:` filter out of build.yml");
// Every line of the list is a `- "path"` entry (merge review of Do first 10, 10/2): an unquoted (`- docs/**`) or
// single-quoted (`- 'test/**'`) entry is a valid GitHub filter that this parse - and scripts/ci-watched-paths.js -
// would skip, so a non-runtime path added that way would deploy on every docs push while every pin below stayed green.
const oddPathsLines = pathsBlock.split("\n").filter(l => l.trim() && !PATHS_ENTRY.test(l));
ok(oddPathsLines.length === 0, "every build.yml `paths:` entry must be written `- \"path\"` (double-quoted, one per line) - this test and scripts/ci-watched-paths.js read only that shape; found " + JSON.stringify(oddPathsLines.map(s => s.trim())));
// self-check on the parse: the block holds the JSX source and nothing from
// the job definition or the other trigger keys.
ok(filter.includes("index-source.html"), "paths filter parse lost `index-source.html` - the block boundary is wrong");
ok(!/runs-on|^\s*jobs:|workflow_dispatch|^\s*steps:/m.test(pathsBlock), "paths filter parse ran past the `paths:` list into the rest of the workflow");

// steps: every `run: node <file>` line.
const stepRuns = Array.from(yml.matchAll(/^\s*run:\s*node\s+(\S+)\s*$/gm)).map(m => m[1]);
const testSteps = stepRuns.filter(p => /^test\//.test(p));
ok(testSteps.length > 0, "could not find any `run: node test/...` step in build.yml");
flush("build.yml parse");

// a. every suite in the chain is a workflow step (the deploy runs the whole
//    chain before it bumps or builds - test.yml does not replace that gate).
chain.forEach(p => ok(stepRuns.includes(p), "suite `" + p + "` is in package.json's test chain but has no `run: node " + p + "` step in build.yml"));
// b. (until 10/2: every suite in the paths filter - retired by Do first 10; a
//    test-only push now runs in test.yml, section 2b, and is no deploy.)
//    Every test step runs BEFORE the version bump and the build (measured on the file
//    without its comment lines - a comment naming `run: node bump-version.js` is no step).
const ymlCode = yml.split("\n").filter(l => !/^\s*#/.test(l)).join("\n");
const bumpAt = ymlCode.indexOf("run: node bump-version.js"), buildAt = ymlCode.indexOf("run: node build.js");
const lastTestAt = Math.max(...testSteps.map(p => ymlCode.indexOf("run: node " + p)));
ok(bumpAt > 0 && buildAt > bumpAt && lastTestAt > 0 && lastTestAt < bumpAt, "every `run: node test/...` step must come before `run: node bump-version.js` and `run: node build.js` (a failing suite stops the deploy before anything is bumped)");
// c. every test step is in the chain (nothing runs in CI that `npm test`,
//    the CLAUDE.md pre-push gate, would not run locally).
testSteps.forEach(p => ok(chain.includes(p), "build.yml runs `" + p + "` but package.json's test chain does not"));
// d. steps run in the chain's order (the fast unit suites gate the slow
//    regression; a re-ordering is a deliberate change, made in both places).
const stepOrder = testSteps.filter(p => chain.includes(p));
ok(JSON.stringify(stepOrder) === JSON.stringify(chain.filter(p => testSteps.includes(p))),
  "build.yml test steps run in a different order than package.json's chain: " + JSON.stringify(stepOrder));
// e. nothing can quietly soften the gate (review 10/2 of Do first 10): no `continue-on-error` anywhere (a failing
//    suite would let the deploy go on), and the ONLY `if:` is the job-level [skip ci] guard - a job `if: false` or a
//    step-level `if:` on a suite would show a green or skipped run while the suite never ran.
ok(!/continue-on-error/.test(ymlCode), "build.yml must not use `continue-on-error` (a failing suite would let the bump and build go on)");
const ymlIfLines = ymlCode.split("\n").filter(l => /^\s*-?\s*if\s*:/.test(l)).map(l => l.replace(/\s+$/, ""));
ok(JSON.stringify(ymlIfLines) === JSON.stringify(["    if: ${{ !contains(github.event.head_commit.message, '[skip ci]') }}"]), "build.yml's only `if:` must be the job-level `if: ${{ !contains(github.event.head_commit.message, '[skip ci]') }}` (no step-level condition on a suite), found " + JSON.stringify(ymlIfLines));
// ... and no `shell:` / `working-directory:` / `defaults:` override (merge review 10/2): `shell: bash -c 'true' {0}` on a
// suite step runs `true` instead of the suite - a green no-op - and a `defaults: run:` block does the same to every step.
// Block or flow style (`defaults: { run: { shell: ... } }`), any level.
const SHELL_OVERRIDE = /(^|[\s{,])(shell|working-directory|defaults)\s*:/m;
ok(!SHELL_OVERRIDE.test(ymlCode), "build.yml must not set `shell:`, `working-directory:` or `defaults:` (an override can turn a suite step into a green no-op)");
ok(SHELL_OVERRIDE.test("        shell: bash -c 'true' {0}") && SHELL_OVERRIDE.test("defaults: { run: { shell: sh } }") && SHELL_OVERRIDE.test("    - { name: x, run: npm test, shell: sh }") && !SHELL_OVERRIDE.test("        run: npm test"), "the shell-override pattern catches a step, a flow-style defaults block and a flow-style step, and no plain run line");
// The generator regression runs LAST in the chain (CLAUDE.md, build.yml): section 1a/1c only align the chain with the
// steps, so dropping it from both would pass them, and section 2e checks only `*.test.*` files.
ok(chain[chain.length - 1] === "test/generator-regression.js", "package.json's test chain must end with `node test/generator-regression.js` (the hard-rule regression, last - the fast unit suites fail first); last entry is `" + chain[chain.length - 1] + "`");
flush("chain vs steps");

// ---- 2. the build filter is exactly the deploy's RUNTIME inputs (review 2026-09-27 Do first 10) ----
// A push matching the filter is a live deploy with an APP_VERSION bump (an update banner on every client), so the
// filter holds what build.js / bump-version.js read, what npm ci installs for the transpile and what Pages serves -
// nothing else. Tests, fixtures, the seed adapter, docs (the seed too), sql, scripts and the edge-function sources
// (deployed by hand) are NOT watched; test.yml (section 2b) runs the whole chain on every push and PR. The list is
// pinned exactly (a change is deliberate, made in build.yml and here together), and the derived pins below make a
// runtime file left out of it fail here instead of silently never deploying.
const RUNTIME_FILTER = [
  "index-source.html", "build.js", "bump-version.js", "package.json", "package-lock.json",
  "config.js", "helpers.js", "rules.js", "east-feed.js", "generator.js", "importer.js", "app-styles.js",
  "vendor/**", "manifest.json", "icon-512.png", "icon-192.png", "apple-touch-icon.png",
  // Prompt 30: the phone-push worker Pages serves beside the page (registered by config.js pushDevice, scope = the app
  // folder) - a worker-only push must run the gate and bump APP_VERSION.
  "sw.js",
  // pin moved deliberately 10/13: Prompt 31 Part B adds the loader list's last module, call-totals.js (the Davenport
  // call-totals counter ported verbatim from its commit eff3b81, re-ported from 686ffe9 on 12/05) - a module-only push must deploy like any loader file.
  "call-totals.js",
  // The CI-owned outputs Pages serves (merge review 10/2): build.yml writes them, but a hand-committed copy pushed to
  // main (with tests, say) must run the gate and be rebuilt over instead of going live unbuilt.
  "index.html", "version.json",
];
ok(JSON.stringify(filter.slice().sort()) === JSON.stringify(RUNTIME_FILTER.slice().sort()), "build.yml's paths filter must be exactly the runtime inputs " + JSON.stringify(RUNTIME_FILTER) + "; found " + JSON.stringify(filter));
ok(new Set(filter).size === filter.length, "build.yml's paths filter lists an entry twice: " + JSON.stringify(filter));
const WP = require(path.join(ROOT, "scripts", "ci-watched-paths.js"));
const watched = (p) => WP.watchedOf([p], filter).length === 1;
const idx = read("index-source.html");
// a. the ?v=APP_VERSION loader list - every script the page loads beside itself - is a subset of the filter.
const loaderM = idx.match(/\[('[^\]]+')\]\.forEach\(function\(f\) \{\s*document\.write\('<script src="'\+f\+'\?v='/);
const loaderFiles = loaderM ? loaderM[1].split(",").map(s => s.trim().replace(/^'|'$/g, "")) : [];
// (moved ON PURPOSE 12/6, S2: generator.js and importer.js left the list - they load on demand for the scheduler, so
// they are checked beside it: watched, present, and named by index-source.html's loadScriptOnce calls)
ok(loaderFiles.length >= 9, "could not parse the ?v=APP_VERSION loader list out of index-source.html (found " + loaderFiles.length + " entries)");
const ON_DEMAND = ["generator.js", "importer.js"];
loaderFiles.concat(ON_DEMAND).forEach(f => {
  ok(watched(f), "loader / on-demand file `" + f + "` is not in build.yml's paths filter - a push changing only it would never deploy");
  ok(fs.existsSync(path.join(ROOT, f)), "loader / on-demand file `" + f + "` does not exist");
});
ON_DEMAND.forEach(f => ok(!loaderFiles.includes(f) && idx.includes('loadScriptOnce("' + f + '")'), "`" + f + "` must load on demand (loadScriptOnce), never in the loader list"));
// b. every local file the page references with a literal href / src (the PWA shell) is in the filter.
const pageRefs = Array.from(idx.matchAll(/\b(?:href|src)="([^"]+)"/g)).map(m => m[1])
  .filter(u => !/^(https?:|data:|blob:|mailto:|#)/.test(u) && !/['+]/.test(u));
const SHELL = ["manifest.json", "apple-touch-icon.png", "icon-192.png", "icon-512.png"];
ok(JSON.stringify(Array.from(new Set(pageRefs)).sort()) === JSON.stringify(SHELL.slice().sort()), "index-source.html's local href / src literals changed (expected the PWA shell " + JSON.stringify(SHELL) + ", found " + JSON.stringify(pageRefs) + ") - a new served file belongs in the filter, RUNTIME_FILTER and this list together");
pageRefs.forEach(u => ok(watched(u), "index-source.html references `" + u + "` but build.yml's paths filter does not watch it (a manifest/icon-only push must bump APP_VERSION)"));
// c. the build inputs: build.js / bump-version.js default to the JSX source, require nothing local, and npm ci reads
//    package.json + package-lock.json; every local require of a loader module resolves to a watched file.
const buildSrc = read("build.js"), bumpSrc = read("bump-version.js");
// pin moved deliberately 12/6 (R3): build.js takes its two paths from the arguments that are not flags (ARGS, beside --local-csp)
const defaultSrcOf = (src) => (src.match(/(?:process\.argv\[2\]|ARGS\[0\]) \|\| "([^"]+)"/) || [])[1] || "";
ok(defaultSrcOf(buildSrc) === "index-source.html" && watched(defaultSrcOf(buildSrc)), "build.js's default source must be the watched index-source.html (found `" + defaultSrcOf(buildSrc) + "`)");
ok(defaultSrcOf(bumpSrc) === "index-source.html" && watched(defaultSrcOf(bumpSrc)), "bump-version.js's default file must be the watched index-source.html (found `" + defaultSrcOf(bumpSrc) + "`)");
["build.js", "bump-version.js", "package.json", "package-lock.json"].forEach(f => ok(watched(f), "build input `" + f + "` missing from build.yml's paths filter"));
[["build.js", buildSrc], ["bump-version.js", bumpSrc]].concat(loaderFiles.filter(f => /^[^/]+\.js$/.test(f)).map(f => [f, read(f)])).forEach(([f, src]) => {
  Array.from(src.matchAll(/require\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g)).map(m => path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1]))).forEach(dep => {
    const file = /\.[a-z]+$/.test(dep) ? dep : dep + ".js";
    ok(watched(file), "`" + f + "` requires `" + file + "`, which build.yml's paths filter does not watch");
  });
});
// d. every tracked file is either watched or a known NON-runtime path, and nothing non-runtime is watched; every
//    filter entry matches a tracked file (no dead entry). A new runtime file (a module, an icon) fails here until it
//    is classified - added to the filter, or its path named below as non-runtime.
const NON_RUNTIME = [/^test\//, /^docs\//, /^sql\//, /^scripts\//, /^edge-functions\//, /^\.github\//, /^(README|CLAUDE)\.md$/, /^\.git(ignore|attributes)$/];
let tracked = [];
try { tracked = cp.execSync("git ls-files", { cwd: ROOT, encoding: "utf8" }).split("\n").map(s => s.trim()).filter(Boolean); } catch (e) { tracked = []; }
ok(tracked.length > 0, "git ls-files listed nothing (the classification below would pass vacuously)");
tracked.forEach(f => {
  const nonRuntime = NON_RUNTIME.some(r => r.test(f));
  ok(watched(f) || nonRuntime, "tracked file `" + f + "` is neither in build.yml's runtime filter nor a known non-runtime path - if the build reads it or Pages serves it, add it to the filter and RUNTIME_FILTER; otherwise name its path in NON_RUNTIME");
  ok(!(watched(f) && nonRuntime), "build.yml's paths filter watches the non-runtime path `" + f + "` (tests / docs / sql / scripts / edge functions are no deploy; test.yml runs the chain on every push)");
});
filter.forEach(g => ok(tracked.some(f => WP.watchedOf([f], [g]).length === 1), "build.yml's paths filter entry `" + g + "` matches no tracked file"));
// e. every tracked test/**/*.test.js reaches `npm test`: in the chain, or required by a chain suite in its folder
//    (test/nov-backups.test.js runs inside test/generator-regression.js - `require("./nov-backups.test.js")`, NB.run -
//    so it is not a chain entry of its own; that would run its 80 synthetic generations twice). The two chain suites
//    named without `.test.` (the generator regression and the contrast gate) are held to the same rule (merge review
//    10/2: dropping the regression from the chain and the steps together passed every other pin).
const SUITE_FILE = /^test\/(.+\.test\.(js|mjs)|generator-regression\.js|ui\/contrast\.mjs)$/;
["test/generator-regression.js", "test/ui/contrast.mjs"].forEach(f => ok(tracked.includes(f), "the suite `" + f + "` is not tracked (section 2e's SUITE_FILE names it)"));
tracked.filter(f => SUITE_FILE.test(f) && !chain.includes(f)).forEach(f => {
  const host = chain.find(c => path.posix.dirname(c) === path.posix.dirname(f) && read(c).includes('require("./' + path.posix.basename(f) + '")'));
  ok(!!host, "test file `" + f + "` is neither in package.json's test chain nor required by a chain suite - a test that never runs cannot fail");
});
ok(!chain.includes("test/nov-backups.test.js") && /require\("\.\/nov-backups\.test\.js"\)/.test(read("test/generator-regression.js")) && /NB\.run\(/.test(read("test/generator-regression.js")), "test/nov-backups.test.js runs inside test/generator-regression.js (require + NB.run), not as a chain entry of its own");
// f. files the page loads INDIRECTLY (review 10/2 of Do first 10): (d) classifies by folder, so a runtime file placed
//    under docs/ or test/ (Pages serves those too) and loaded through the generator worker, a relative fetch or the
//    manifest would pass it and never deploy. (1) the worker's importScripts list (helpers.js GEN_WORKER_MODULES) is
//    loader files only; (2) every path-shaped relative literal handed to fetch / importScripts / new URL / new Worker /
//    serviceWorker.register / sendBeacon / window.open in index-source.html and every watched root .js file (the loader
//    modules; since the 10/2 merge also any later root runtime script such as a service worker) is watched - no
//    exemption since the merge review: the CI-owned index.html and version.json are in the filter too, so a service
//    worker's `fetch("./index.html")` offline fallback passes; (3) every manifest icon is watched.
const GWM = require(path.join(ROOT, "helpers.js")).GEN_WORKER_MODULES;
ok(Array.isArray(GWM) && GWM.length > 0, "could not read helpers.js GEN_WORKER_MODULES (the generator worker's importScripts list)");
// (moved ON PURPOSE 12/6, S2: generator.js is an on-demand module now - the worker may import a loader file or one of those)
(GWM || []).forEach(f => ok((loaderFiles.includes(f) || ON_DEMAND.includes(f)) && watched(f), "the generator worker imports `" + f + "` (helpers.js GEN_WORKER_MODULES), which is not a watched ?v= loader or on-demand file - a push changing only it would never deploy"));
// The first argument may be a literal or `<name> + "literal"` (a base-folder prefix such as `silvisBase + "sw.js"`).
const URL_CALL = /\b(fetch|importScripts|new\s+URL|new\s+Worker|new\s+SharedWorker|serviceWorker\.register|sendBeacon|window\.open)\s*\(\s*(?:[A-Za-z_$][\w$.]*\s*\+\s*)?(['"`])([^'"`]*)/g;
const relUrlsOf = (src) => Array.from(String(src).matchAll(URL_CALL)).map(m => (m[3].match(/^(?:\.\/)?([A-Za-z0-9_][A-Za-z0-9_.\/-]*)(?:[?#]|\$\{|$)/) || [])[1]).filter(Boolean);
// Scanned: the page and every WATCHED root .js file except the build tooling (the loader modules today; a service
// worker such as Prompt 30's sw.js once it is listed - its own importScripts / fetch literals are then checked too).
// vendor/** is the registry's minified bytes, pinned by hash in section 8, and is not scanned.
const URL_SCANNED = ["index-source.html"].concat(tracked.filter(f => /^[^/]+\.js$/.test(f) && watched(f) && !["build.js", "bump-version.js"].includes(f)));
ok(loaderFiles.filter(f => /^[^/]+\.js$/.test(f)).every(f => URL_SCANNED.includes(f)), "the relative-URL scan must cover every root ?v= loader module (scanned: " + JSON.stringify(URL_SCANNED) + ")");
const relUrls = [];
URL_SCANNED.forEach(f => relUrlsOf(f === "index-source.html" ? idx : read(f)).forEach(u => relUrls.push([f, u])));
ok(relUrls.some(([, u]) => u === "version.json"), "the relative-URL scan no longer finds the page's version.json fetch (the scan itself is broken)");
// The scan itself, on the shapes a service-worker registration and its imports take (merge of main into Do first 10,
// 10/2: Prompt 30 adds sw.js - it must fail this section until it is in the filter and RUNTIME_FILTER).
const swShapes = 'navigator.serviceWorker.register("sw.js?v=" + APP_VERSION, { scope: "./" }); navigator.serviceWorker.register(`./sw.js?v=${APP_VERSION}`);'
  + ' navigator.serviceWorker.register(silvisBase + "sw.js"); importScripts("push-helpers.js?v=1"); fetch(`${SUPABASE_URL}/rest/v1/x`); fetch("https://example.org/sw.js"); fetch(base + "/rest/v1/y");';
ok(JSON.stringify(relUrlsOf(swShapes)) === JSON.stringify(["sw.js", "sw.js", "sw.js", "push-helpers.js"]), "the relative-URL scan must read sw.js out of a literal, a template and a `base + \"sw.js\"` registration and a relative importScripts, and nothing out of a Supabase / absolute / rooted URL; got " + JSON.stringify(relUrlsOf(swShapes)));
const swFallback = 'fetch("./index.html", { cache: "no-store" }); caches.match("./index.html"); clients.openWindow("./?day=1"); fetch("version.json?t=" + Date.now());';
ok(JSON.stringify(relUrlsOf(swFallback)) === JSON.stringify(["index.html", "version.json"]) && relUrlsOf(swFallback).every(watched), "a service worker's offline fallback (`fetch(\"./index.html\")`) and the version check read as the watched CI-owned index.html / version.json; got " + JSON.stringify(relUrlsOf(swFallback)));
relUrls.forEach(([f, u]) => ok(watched(u), "`" + f + "` loads the relative URL `" + u + "`, which build.yml's paths filter does not watch - a runtime file belongs in the filter and RUNTIME_FILTER together"));
const manifest = JSON.parse(read("manifest.json"));
ok(Array.isArray(manifest.icons) && manifest.icons.length > 0, "manifest.json lists no icons (the parse below would pass vacuously)");
(manifest.icons || []).forEach(i => ok(watched(String(i.src).replace(/^\.\//, "")), "manifest.json icon `" + i.src + "` is not in build.yml's paths filter"));
// g. the guard bites on a NEW runtime file (merge of main into Do first 10, 10/2): a root module, a root service worker
//    or an icon outside the known non-runtime folders is either watched (it deploys) or, tracked but not yet listed,
//    failed by (d)'s classification until it is added to build.yml's filter and RUNTIME_FILTER together - a two-line
//    change, never a silent no-deploy. This section pins the half that keeps (d) able to bite: NON_RUNTIME must never
//    classify such a name. (Probe names no commit will track; Prompt 30's sw.js takes exactly this path.)
["sw.js", "ci-probe-module.js", "ci-probe-sw.js", "ci-probe-icon-96.png", "ci-probe/x.js", "manifest.json", "index.html", "version.json"].forEach(p => {
  ok(!NON_RUNTIME.some(r => r.test(p)), "NON_RUNTIME classifies the runtime-shaped name `" + p + "` as non-runtime - section (d) would then pass it unwatched, and a push changing only it would never deploy");
});
["ci-probe-module.js", "ci-probe-sw.js", "ci-probe-icon-96.png", "ci-probe/x.js"].forEach(p => ok(!tracked.includes(p), "the probe name `" + p + "` is tracked - pick another probe name"));
flush("build filter = runtime inputs");

// ---- 2b. test.yml: the whole chain on every push and pull request (review 2026-09-27 Do first 10) ----
// Read-only: no paths / branches filter, contents: read, the same actions and SHAs as build.yml (section 8), the same
// Node, npm ci, then `npm test` - the chain itself, so "chain = steps" holds by construction - with EXPORTS_OFFLINE=1
// and the default wall-clock budgets; no bump, no build, no commit-back; superseded runs of a ref are cancelled.
const tymlPath = path.join(ROOT, ".github", "workflows", "test.yml");
ok(fs.existsSync(tymlPath), ".github/workflows/test.yml is missing (the chain on every push and PR)");
const tyml = fs.existsSync(tymlPath) ? read(".github/workflows/test.yml") : "";
const tymlCode = tyml.split("\n").filter(l => !/^\s*#/.test(l)).join("\n");
const tOn = (tymlCode.match(/^on:[ \t]*\n((?:[ \t]+\S.*\n?)+)/m) || [])[1] || "";
ok(JSON.stringify(tOn.trim().split("\n").map(s => s.trim())) === JSON.stringify(["push:", "pull_request:"]), "test.yml must trigger on bare `push:` and `pull_request:` (no paths / branches filter - every push to any branch and every PR); found " + JSON.stringify(tOn.trim()));
ok(!/^\s*(paths|paths-ignore|branches|branches-ignore|tags)\s*:/m.test(tymlCode), "test.yml carries a paths / branches filter");
ok(/^permissions:[ \t]*\n {2}contents: read[ \t]*\n(?! )/m.test(tymlCode + "\n"), "test.yml must declare workflow-level `permissions:\\n  contents: read` and nothing else");
ok(!/write/.test(tymlCode) && !/^ {4}permissions:/m.test(tymlCode), "test.yml must grant no write permission (no job-level permissions block either)");
ok(/^concurrency:[ \t]*\n {2}group: test-\$\{\{ github\.ref \}\}[ \t]*\n {2}cancel-in-progress: true[ \t]*$/m.test(tymlCode), "test.yml must set `concurrency: group: test-${{ github.ref }}` with `cancel-in-progress: true` (a newer push to the ref cancels the superseded run)");
const tRuns = Array.from(tymlCode.matchAll(/^\s*run:\s*(.+?)\s*$/gm)).map(m => m[1]);
// pin moved deliberately 12/6 (the render check's PR - SEC 1446): npm ci runs with --ignore-scripts here as in build.yml
ok(JSON.stringify(tRuns) === JSON.stringify(["npm ci --no-audit --no-fund --ignore-scripts", "npm test"]), "test.yml must run exactly `npm ci --no-audit --no-fund --ignore-scripts` then `npm test` (the chain itself; no step of its own), found " + JSON.stringify(tRuns));
const tTestStep = tymlCode.split(/\n(?=\s*-\s*name:)/).find(b => /run:\s*npm test\s*$/m.test(b)) || "";
ok(/env:\s*\n\s+EXPORTS_OFFLINE:\s*"1"/.test(tTestStep), "test.yml's npm test step must set env EXPORTS_OFFLINE: \"1\" (a runner never reads the live project)");
ok(!/SILVIS_GEN_BUDGET_MS\s*:/.test(tymlCode) && !/SILVIS_RULES_BUDGET_MS\s*:/.test(tymlCode), "test.yml must not set SILVIS_GEN_BUDGET_MS / SILVIS_RULES_BUDGET_MS - the default budgets are the gate");
ok(!/git (push|commit)|bump-version|build\.js|pages/i.test(tymlCode), "test.yml must not bump, build, commit, push or deploy (read-only)");
// review 10/2: nothing quietly turns the run off or green (no `if:` at any level, no continue-on-error), a hung suite
// cannot burn the 6 h default, and the checkout leaves no token in .git/config.
ok(!/^\s*-?\s*if\s*:/m.test(tymlCode), "test.yml must carry no `if:` (a job- or step-level condition would show a skipped run while no suite ran)");
ok(!/continue-on-error/.test(tymlCode), "test.yml must not use `continue-on-error` (a failing suite would read as a green run)");
ok(!SHELL_OVERRIDE.test(tymlCode), "test.yml must not set `shell:`, `working-directory:` or `defaults:` (merge review 10/2: `shell: bash -c 'true' {0}` under `run: npm test` is a green no-op)");
const tTimeout = Number((tymlCode.match(/^ {4}timeout-minutes:\s*(\d+)\s*$/m) || [])[1]);
ok(tTimeout >= 10 && tTimeout <= 60, "test.yml's job must set `timeout-minutes:` between 10 and 60 (found " + tTimeout + ")");
ok(/uses: actions\/checkout@\S+[^\n]*\n\s+with:[ \t]*\n\s+persist-credentials: false[ \t]*$/m.test(tymlCode), "test.yml's checkout must set `with: persist-credentials: false` (nothing here pushes)");
flush("test.yml");

// ---- 2c. build.yml's whole `on:` block (10/4) ----
// Section 2 pins the paths list; this pins the rest of the trigger exactly. `push:` holds `branches: [main]` and the
// paths list and nothing else: no paths-ignore (GitHub refuses it beside `paths:`, and in place of it the same list
// would turn the deploy filter inside out), no branches-ignore / tags / tags-ignore. `workflow_dispatch:` is there (the
// manual recovery the commit step's ::error:: names) with no inputs. There is no other trigger: a pull_request,
// schedule, release or workflow_run event would run the job, with its contents: write bump, build and commit-back,
// on something other than a push to main. A small block-YAML
// reader does the reading. It skips blank and comment lines, strips trailing comments and reads a flow list
// `[a, b]` as well as a block list. It fails closed on any shape it cannot read: the string or flow form of `on`, a
// line it cannot place. The reader is proved on mutated copies of build.yml in memory; the file itself is not touched.
function yamlStripComment(s) {
  let q = null, prev = null; // prev: the last non-blank character outside a quoted scalar
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q) q = null; continue; }
    if ((c === '"' || c === "'") && (prev === null || ":-[{,".includes(prev))) { q = c; continue; } // a quote opens only a scalar
    if (c === "#" && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).replace(/\s+$/, "");
    if (!/\s/.test(c)) prev = c;
  }
  return s.replace(/\s+$/, "");
}
const yamlLinesOf = (text) => String(text).replace(/\r\n/g, "\n").split("\n").map(raw => {
  const s = yamlStripComment(raw);
  return { ind: (s.match(/^ */) || [""])[0].length, text: s.trim(), tab: /^ *\t/.test(s) };
}).filter(l => l.text);
// The lines at indentation `ind` from `from` on, each with its deeper lines as children: { key (null for `- item`), value
// (the inline rest, "" when none), children }. Stops at the first shallower line; a line deeper than its block's own
// indentation without a parent line, a tab indent or a line that is neither `key:` nor `- item` is an error.
function yamlBlock(lines, from, ind) {
  const nodes = [];
  let i = from;
  while (i < lines.length && lines[i].ind >= ind) {
    const l = lines[i];
    if (l.tab) return { nodes, next: i, error: "a tab-indented line: `" + l.text + "`" };
    if (l.ind > ind) return { nodes, next: i, error: "a line indented past its block: `" + l.text + "`" };
    let key = null, value = "";
    const seq = l.text.match(/^-(?:\s+(.*))?$/);
    if (seq) value = seq[1] || "";
    else {
      const m = l.text.match(/^("[^"]*"|'[^']*'|[^\s"'#\-[{][^:]*?)\s*:(?:\s+(.*))?$/);
      if (!m) return { nodes, next: i, error: "neither `key:` nor `- item`: `" + l.text + "`" };
      key = m[1].replace(/^(["'])(.*)\1$/, "$2"); value = m[2] || "";
    }
    i++;
    let children = [];
    if (i < lines.length && lines[i].ind > ind) {
      const sub = yamlBlock(lines, i, lines[i].ind);
      if (sub.error) return { nodes, next: sub.next, error: sub.error };
      children = sub.nodes; i = sub.next;
    }
    nodes.push({ key, value, children });
  }
  return { nodes, next: i, error: null };
}
const yamlScalar = (s) => String(s).trim().replace(/^(["'])(.*)\1$/, "$2");
// A node's list: the flow form `[a, "b"]` or `- a` items with no nesting; null for any other shape (a bare scalar too).
function yamlScalarList(node) {
  if (node.value) {
    const m = node.value.match(/^\[(.*)\]$/);
    if (!m || node.children.length) return null;
    return m[1].trim() ? m[1].split(",").map(yamlScalar) : [];
  }
  if (!node.children.length || node.children.some(n => n.key !== null || n.children.length)) return null;
  return node.children.map(n => yamlScalar(n.value));
}
// { problems: [...], paths: the push paths entries as read here (null when unread) } for a workflow text.
function buildOnRead(y) {
  const problems = [];
  const lines = yamlLinesOf(y);
  // review 10/11: any tab-led line fails closed first - a tab at column 0 reads as indent 0, so the block reader alone ended
  // there silently (GitHub's parser refuses tab indentation, i.e. the workflow would stop running while this passed)
  const tabLine = lines.find(l => l.tab || /^\t/.test(l.text));
  if (tabLine) return { problems: ["build.yml has a tab-indented line: `" + tabLine.text + "`"], paths: null };
  const onTops = lines.filter(l => l.ind === 0 && /^["']?on["']?\s*:/i.test(l.text));
  if (onTops.length !== 1) return { problems: ["build.yml must have exactly ONE top-level `on:` key, found " + onTops.length], paths: null };
  if (onTops[0].text !== "on:") return { problems: ["build.yml's trigger must be the block mapping `on:` (no string / flow / inline form), found `" + onTops[0].text + "`"], paths: null };
  const at = lines.indexOf(onTops[0]);
  if (!(at + 1 < lines.length && lines[at + 1].ind > 0)) return { problems: ["build.yml's `on:` block is empty"], paths: null };
  const blk = yamlBlock(lines, at + 1, lines[at + 1].ind);
  if (blk.error) return { problems: ["build.yml's `on:` block does not read as a block mapping: " + blk.error], paths: null };
  if (blk.next < lines.length && lines[blk.next].ind !== 0) return { problems: ["build.yml's `on:` block ends on a line that is not a top-level key: `" + lines[blk.next].text + "`"], paths: null };
  const keys = blk.nodes.map(n => n.key);
  if (JSON.stringify(keys.slice().sort()) !== JSON.stringify(["push", "workflow_dispatch"])) problems.push("build.yml must trigger on exactly `push` and `workflow_dispatch`, each once (no pull_request, schedule, release, workflow_run or other event), found " + JSON.stringify(keys));
  let paths = null;
  const push = blk.nodes.find(n => n.key === "push");
  if (push) {
    if (push.value) problems.push("build.yml's `push:` must be a block mapping, found `push: " + push.value + "`");
    const pk = push.children.map(n => n.key);
    if (JSON.stringify(pk.slice().sort()) !== JSON.stringify(["branches", "paths"])) problems.push("build.yml's `push:` must hold exactly `branches:` and `paths:`, each once (no paths-ignore, branches-ignore, tags or tags-ignore), found " + JSON.stringify(pk));
    const br = push.children.find(n => n.key === "branches");
    const brList = br ? yamlScalarList(br) : null;
    if (JSON.stringify(brList) !== JSON.stringify(["main"])) problems.push("build.yml's `push: branches:` must be exactly [main], found " + (br ? (br.value ? "`" + br.value + "`" : JSON.stringify(brList)) : "none"));
    const pa = push.children.find(n => n.key === "paths");
    paths = pa ? yamlScalarList(pa) : null;
    if (!pa || pa.value || !paths || !paths.length) problems.push("build.yml's `push: paths:` must be a block list of entries (section 2 pins its content)");
  }
  const wd = blk.nodes.find(n => n.key === "workflow_dispatch");
  if (wd && ((wd.value !== "{}" && wd.value !== "") || wd.children.length)) problems.push("build.yml's `workflow_dispatch:` must be `workflow_dispatch: {}` (the manual run, no inputs), found `workflow_dispatch: " + wd.value + "`" + (wd.children.length ? " with " + wd.children.length + " nested line(s)" : ""));
  return { problems, paths };
}
const onRead = buildOnRead(yml);
ok(onRead.problems.length === 0, "build.yml's `on:` block: " + onRead.problems.join(" | "));
ok(JSON.stringify(onRead.paths) === JSON.stringify(filter), "the `on:` reader must see the same paths list as section 2's parse (it read " + JSON.stringify(onRead.paths) + ")");
// The reader on mutated copies of build.yml (in memory). Every mutation must change the text: a replace that missed its
// anchor would test the unchanged file and pass vacuously.
const BR_LINE = "\n    branches: [main]\n", WD_LINE = "\n  workflow_dispatch: {}";
ok(yml.includes(BR_LINE) && yml.includes(WD_LINE) && yml.includes("\non:\n  push:\n"), "build.yml's `on:` block no longer has the anchors the mutation proofs below edit (`on:` / `  push:` / `    branches: [main]` / `  workflow_dispatch: {}`) - update the proofs with the block");
const mutate = (label, from, to) => { const m = yml.replace(from, to); ok(m !== yml, "the mutation proof `" + label + "` did not change build.yml (its anchor is gone)"); return m; };
const onMustPass = [
  ["branches quoted", mutate("branches quoted", BR_LINE, "\n    branches: [\"main\"]\n")],
  ["branches as a block list", mutate("branches as a block list", BR_LINE, "\n    branches:\n      - main\n")],
  ["a comment naming a trigger", mutate("a comment naming a trigger", WD_LINE, "\n  # pull_request: is deliberately not a trigger\n  workflow_dispatch: {}")],
  ["workflow_dispatch as null", mutate("workflow_dispatch as null", WD_LINE, "\n  workflow_dispatch:")],
];
onMustPass.forEach(([label, y]) => { const r = buildOnRead(y); ok(r.problems.length === 0, "the `on:` reader must accept the equivalent form `" + label + "`, got " + JSON.stringify(r.problems)); });
const onMustFail = [
  ["a second branch", mutate("a second branch", BR_LINE, "\n    branches: [main, dev]\n"), /`push: branches:` must be exactly \[main\], found `\[main, dev\]`/],
  ["a branch glob", mutate("a branch glob", BR_LINE, "\n    branches: [\"**\"]\n"), /`push: branches:` must be exactly \[main\], found `\["\*\*"\]`/],
  ["a second branch in block form", mutate("a second branch in block form", BR_LINE, "\n    branches:\n      - main\n      - dev\n"), /`push: branches:` must be exactly \[main\], found \["main","dev"\]/],
  ["branches as a bare scalar", mutate("branches as a bare scalar", BR_LINE, "\n    branches: main\n"), /`push: branches:` must be exactly \[main\], found `main`/],
  ["no branches", mutate("no branches", BR_LINE, "\n"), /must hold exactly `branches:` and `paths:`[^]*found \["paths"\]/],
  ["paths-ignore beside paths", mutate("paths-ignore beside paths", BR_LINE, "\n    branches: [main]\n    paths-ignore:\n      - \"docs/**\"\n"), /must hold exactly `branches:` and `paths:`[^]*"paths-ignore"/],
  ["paths-ignore instead of paths", mutate("paths-ignore instead of paths", /\n {4}paths:\n/, "\n    paths-ignore:\n"), /must hold exactly `branches:` and `paths:`[^]*found \["branches","paths-ignore"\]/],
  ["branches-ignore", mutate("branches-ignore", BR_LINE, "\n    branches: [main]\n    branches-ignore: [dev]\n"), /must hold exactly `branches:` and `paths:`[^]*"branches-ignore"/],
  ["tags", mutate("tags", BR_LINE, "\n    branches: [main]\n    tags:\n      - \"v*\"\n"), /must hold exactly `branches:` and `paths:`[^]*"tags"/],
  ["a pull_request trigger", mutate("a pull_request trigger", WD_LINE, "\n  pull_request:\n    branches: [main]\n  workflow_dispatch: {}"), /exactly `push` and `workflow_dispatch`[^]*"pull_request"/],
  ["a pull_request_target trigger", mutate("a pull_request_target trigger", WD_LINE, "\n  pull_request_target: {}\n  workflow_dispatch: {}"), /exactly `push` and `workflow_dispatch`[^]*"pull_request_target"/],
  ["a schedule trigger", mutate("a schedule trigger", WD_LINE, "\n  schedule:\n    - cron: \"0 3 * * *\"\n  workflow_dispatch: {}"), /exactly `push` and `workflow_dispatch`[^]*"schedule"/],
  ["a workflow_run trigger", mutate("a workflow_run trigger", WD_LINE, "\n  workflow_run:\n    workflows: [Tests]\n    types: [completed]\n  workflow_dispatch: {}"), /exactly `push` and `workflow_dispatch`[^]*"workflow_run"/],
  ["no workflow_dispatch", mutate("no workflow_dispatch", WD_LINE, ""), /exactly `push` and `workflow_dispatch`[^]*found \["push"\]/],
  ["workflow_dispatch with inputs", mutate("workflow_dispatch with inputs", WD_LINE, "\n  workflow_dispatch:\n    inputs:\n      force:\n        type: boolean"), /`workflow_dispatch: \{\}`/],
  ["a second push key", mutate("a second push key", WD_LINE, "\n  workflow_dispatch: {}\n  push:\n    branches: [dev]"), /exactly `push` and `workflow_dispatch`, each once/],
  ["the flow form of on", mutate("the flow form of on", "\non:\n", "\non: [push, workflow_dispatch]\nx_was_on:\n"), /block mapping `on:`/],
  ["a second top-level on", yml + "\n\"on\":\n  pull_request: {}\n", /exactly ONE top-level `on:`/],
  ["a line indented past its block", mutate("a line indented past its block", WD_LINE, "\n   release: {}\n  workflow_dispatch: {}"), /does not read as a block mapping/],
  // review 10/11: a tab at column 0 counted as indent 0 and ended the block silently (GitHub refuses tab indents outright)
  ["a tab-led line at column 0 after the block", mutate("a tab-led line at column 0 after the block", WD_LINE, "\n  workflow_dispatch: {}\n\tpull_request: {}"), /tab-indented line/],
  ["a tab-led line at column 0 inside the block", mutate("a tab-led line at column 0 inside the block", WD_LINE, "\n\tpull_request: {}\n  workflow_dispatch: {}"), /tab-indented line/],
];
onMustFail.forEach(([label, y, want]) => { const r = buildOnRead(y); ok(r.problems.some(p => want.test(p)), "the `on:` reader must refuse `" + label + "` with a problem matching " + want + ", got " + JSON.stringify(r.problems)); });
flush("build.yml on: block");

// ---- 3. step environment pins --------------------------------------------
// The exports suite's live ER-panel section needs network to Supabase; CI runs
// it offline so a transient fetch failure can never turn a live deploy red.
const stepBlocks = yml.split(/\n(?=\s*-\s*name:)/);
const exportsStep = stepBlocks.find(b => /run:\s*node test\/exports\.test\.js/.test(b)) || "";
ok(exportsStep.length > 0, "no build.yml step runs test/exports.test.js");
ok(/EXPORTS_OFFLINE:\s*"1"/.test(exportsStep), "the exports step must set env EXPORTS_OFFLINE: \"1\" (CI has no business reading the live project; test/exports.test.js honours the switch and prints a note)");
ok(/process\.env\.EXPORTS_OFFLINE === "1"/.test(read("test/exports.test.js")), "test/exports.test.js no longer honours EXPORTS_OFFLINE=1");
// The regression keeps its default budget in CI (runners read ~3.6 s; the
// budget is a failing assertion by design - raise it locally, never in CI).
// (an env ASSIGNMENT `NAME:` is what is refused; a comment may name the variable)
ok(!/SILVIS_GEN_BUDGET_MS\s*:/.test(yml), "build.yml must not set SILVIS_GEN_BUDGET_MS - the regression's default budget is the CI gate");
ok(!/SILVIS_RULES_BUDGET_MS\s*:/.test(yml), "build.yml must not set SILVIS_RULES_BUDGET_MS - the rules suite's default budget is the CI gate");
flush("step env pins");

// ---- 4. rules.test.js wall-clock gate: overridable, never a warning --------
const rulesSrc = read("test/rules.test.js");
ok(/process\.env\.SILVIS_RULES_BUDGET_MS/.test(rulesSrc), "test/rules.test.js has no SILVIS_RULES_BUDGET_MS override for its wall-clock gate");
ok(/SILVIS_RULES_BUDGET_MS[\s\S]{0,80}:\s*5000\b/.test(rulesSrc), "test/rules.test.js wall-clock default must be 5000 ms");
ok(!/limit 2000/.test(rulesSrc), "test/rules.test.js still carries the fixed 2000 ms wall-clock gate");
// Behaviour: a 1 ms budget must FAIL the suite (exit 1 + FAIL line), proving
// the gate is an assertion and not a printed warning.
const tiny = cp.spawnSync(process.execPath, [path.join(ROOT, "test", "rules.test.js")], { env: Object.assign({}, process.env, { SILVIS_RULES_BUDGET_MS: "1" }), encoding: "utf8" });
ok(tiny.status === 1, "rules.test.js with SILVIS_RULES_BUDGET_MS=1 exited " + tiny.status + "; expected 1 (the budget must be a failing assertion)");
ok(/FAIL: test file took \d+ ms \(budget 1 ms via SILVIS_RULES_BUDGET_MS\)/.test(tiny.stderr || ""), "rules.test.js did not print the budget FAIL line; stderr: " + String(tiny.stderr || "").trim().slice(0, 200));
// The other two gates ride SILVIS_GEN_BUDGET_MS: the generator regression
// (default 10000 ms, a failing `ok(total <= BUDGET_MS ...)`) and the holidays
// suite (default 4000 ms, a hard exit). Static pins only - the regression is
// far too slow to spawn twice, and its own header forbids a warning.
const genSrc = read("test/generator-regression.js");
ok(/process\.env\.SILVIS_GEN_BUDGET_MS/.test(genSrc), "test/generator-regression.js has no SILVIS_GEN_BUDGET_MS override for its wall-clock budget");
ok(/SILVIS_GEN_BUDGET_MS[\s\S]{0,80}:\s*10000\b/.test(genSrc), "test/generator-regression.js wall-clock default must be 10000 ms (the CI gate)");
ok(/ok\(total <= BUDGET_MS/.test(genSrc), "test/generator-regression.js budget must stay a failing assertion (`ok(total <= BUDGET_MS ...)`), never a warning");
const holSrc = read("test/holidays.test.js");
ok(/process\.env\.SILVIS_GEN_BUDGET_MS/.test(holSrc), "test/holidays.test.js no longer shares SILVIS_GEN_BUDGET_MS for its wall-clock limit");
ok(/SILVIS_GEN_BUDGET_MS[\s\S]{0,80}:\s*4000\b/.test(holSrc), "test/holidays.test.js wall-clock default must be 4000 ms");
ok(/if \(total > LIMIT_MS\) \{[^\n]*process\.exit\(1\)/.test(holSrc), "test/holidays.test.js wall-clock limit must stay a hard exit(1)");
// The water-fill suite (9/23 fix stage: the November 2026 fixture case moved out of
// the regression so that one stays under 10 s) rides the same variable: default
// 6000 ms, a failing `ok(total <= BUDGET_MS ...)`.
const wfSrc = read("test/water-fill.test.js");
ok(/process\.env\.SILVIS_GEN_BUDGET_MS/.test(wfSrc), "test/water-fill.test.js has no SILVIS_GEN_BUDGET_MS override for its wall-clock budget");
ok(/SILVIS_GEN_BUDGET_MS[\s\S]{0,80}:\s*6000\b/.test(wfSrc), "test/water-fill.test.js wall-clock default must be 6000 ms (the CI gate)");
ok(/ok\(total <= BUDGET_MS/.test(wfSrc), "test/water-fill.test.js budget must stay a failing assertion (`ok(total <= BUDGET_MS ...)`), never a warning");
// The painting suite (Prompt 32 step 5, 10/12: its own step for the same reason) rides it too: default 4000 ms, a
// failing `ok(total <= BUDGET_MS ...)`.
const ptSrc = read("test/painting.test.js");
ok(/process\.env\.SILVIS_GEN_BUDGET_MS/.test(ptSrc), "test/painting.test.js has no SILVIS_GEN_BUDGET_MS override for its wall-clock budget");
ok(/SILVIS_GEN_BUDGET_MS[\s\S]{0,80}:\s*4000\b/.test(ptSrc), "test/painting.test.js wall-clock default must be 4000 ms (the CI gate)");
ok(/ok\(total <= BUDGET_MS/.test(ptSrc), "test/painting.test.js budget must stay a failing assertion (`ok(total <= BUDGET_MS ...)`), never a warning");
// The derived-week suite (11/22: the 11/11 block moved out of the regression for the same reason) rides it too: default
// 4000 ms, a failing `ok(total <= BUDGET_MS ...)` - and the regression no longer runs those cases itself.
const dwSrc = read("test/derived-weeks.test.js");
ok(/process\.env\.SILVIS_GEN_BUDGET_MS/.test(dwSrc), "test/derived-weeks.test.js has no SILVIS_GEN_BUDGET_MS override for its wall-clock budget");
ok(/SILVIS_GEN_BUDGET_MS[\s\S]{0,80}:\s*4000\b/.test(dwSrc), "test/derived-weeks.test.js wall-clock default must be 4000 ms (the CI gate)");
ok(/ok\(total <= BUDGET_MS/.test(dwSrc), "test/derived-weeks.test.js budget must stay a failing assertion (`ok(total <= BUDGET_MS ...)`), never a warning");
ok(chain.includes("test/derived-weeks.test.js") && chain.indexOf("test/derived-weeks.test.js") < chain.indexOf("test/generator-regression.js") && !/DW_RUNS/.test(genSrc), "test/derived-weeks.test.js must be a chain entry of its own, before the regression, and the regression must not carry the derived-week runs as well (they would run twice)");
flush("rules wall-clock gate");

// ---- 5. docs statements the 2026-09-23 review found stale ------------------
const readme = read("README.md");
ok(/npm test && node build\.js/.test(readme), "README.md build recipe must read `npm test && node build.js` (CLAUDE.md's pre-push gate)");
ok(/npm run smoke/.test(readme), "README.md build recipe must mention `npm run smoke` for index-source.html changes");
ok(!/node test\/rules\.test\.js && node test\/east-feed\.test\.js && node test\/generator-regression\.js/.test(readme), "README.md still lists the three-suite recipe instead of the npm chain");
const efReadme = read("edge-functions/README.md");
ok(!/has been deployed yet/.test(efReadme), "edge-functions/README.md still says nothing has been deployed");
ok(/deploy record/i.test(efReadme), "edge-functions/README.md lacks a deploy record (the dated 'Deploy record' paragraph; its dates and versions are free to change)");
const section4 = (efReadme.split("## 4.")[1] || "").split("## 5.")[0];
ok((section4.match(/vault\.decrypted_secrets/g) || []).length >= 2 && /silvis_cron_secret/.test(section4), "edge-functions/README.md section 4 must show both cron statements reading the secret from Vault (silvis_cron_secret) at run time");
ok(!/'<CRON_SECRET>'\)/.test(efReadme), "edge-functions/README.md still pastes '<CRON_SECRET>' into a cron command");
const onHeader = read("edge-functions/office-notifications/index.ts").split("\n").slice(0, 80).join("\n");
ok(!/NOT in sql\/schema\.sql/.test(onHeader), "office-notifications/index.ts header still says the baseline table is not in sql/schema.sql");
ok(/office_notification_state/.test(read("sql/schema.sql")), "sql/schema.sql no longer defines office_notification_state");
const schemaReview = read("docs/SCHEMA-REVIEW.md");
const efLine = schemaReview.split("\n").find(l => /^\|\s*`east_forecast`/.test(l)) || "";
ok(efLine.length > 0, "docs/SCHEMA-REVIEW.md has no east_forecast table row");
ok(!/not yet applied/.test(efLine), "docs/SCHEMA-REVIEW.md still says east_forecast is not yet applied to the live DB");
flush("docs statements");

// ---- 6. scripts/: --help is help, an unknown flag is refused, docs/ untouched ----
// (audit T1, 9/23: `preview-generate.js --help` used to run a live-data generate
// and overwrite the committed docs/PREVIEW-*.{md,json} publish record in place.)
const scriptsDir = path.join(ROOT, "scripts");
const scriptFiles = fs.readdirSync(scriptsDir).filter(f => /\.js$/.test(f)).sort();
ok(scriptFiles.length >= 7, "expected the seven Node scripts under scripts/, found " + scriptFiles.length + ": " + scriptFiles.join(", "));
const docsDir = path.join(ROOT, "docs");
// recursive (review 9/23): a file written inside a docs/ subfolder must trip the guard too
const walkFiles = (dir, rel) => fs.readdirSync(dir).sort().flatMap(f => { const p = path.join(dir, f), st = fs.statSync(p); return st.isDirectory() ? walkFiles(p, rel + f + "/") : [[rel + f, st.size + ":" + st.mtimeMs]]; });
const docsSnapshot = () => JSON.stringify(walkFiles(docsDir, ""));
// B10 (9/23): docs/screenshots/ was dropped (the review shots carried the local harness URL), so docs/ has no subfolder
// today; the walker still recurses - proven on a temp tree rather than on a folder that must exist.
{
  const tmpWalk = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-ci-walk-"));
  fs.mkdirSync(path.join(tmpWalk, "sub")); fs.writeFileSync(path.join(tmpWalk, "sub", "f.txt"), "x", "utf8"); fs.writeFileSync(path.join(tmpWalk, "top.txt"), "y", "utf8");
  ok(walkFiles(tmpWalk, "").map(([r]) => r).join(",") === "sub/f.txt,top.txt", "the docs/ snapshot walker recurses into subfolders (nested paths appear as 'sub/f.txt')");
  fs.rmSync(tmpWalk, { recursive: true, force: true });
}
const docsBefore = docsSnapshot();
const spawnScript = (f, arg) => cp.spawnSync(process.execPath, [path.join(scriptsDir, f), arg], { cwd: ROOT, encoding: "utf8", timeout: 60000, env: Object.assign({}, process.env, { SILVIS_SUPABASE_WORKDIR: "" }) });
// SIL 12/7 (Fierce 2027): the read-only measuring tools in scripts/fierce-2027/ honour the same contract - help is
// help, an unknown flag is refused, never a run (and every output path of theirs is refused inside the checkout)
const toolFiles = fs.readdirSync(path.join(scriptsDir, "fierce-2027")).filter(f => /\.js$/.test(f)).sort().map(f => "fierce-2027/" + f);
ok(JSON.stringify(toolFiles) === JSON.stringify(["fierce-2027/measure-fill.js", "fierce-2027/s1-release-list.js", "fierce-2027/snapshot-anon.js"]), "scripts/fierce-2027/ holds the three measuring tools (a new one is added here): " + toolFiles.join(", "));
scriptFiles.concat(toolFiles).forEach(f => {
  ["--help", "-h"].forEach(flag => {
    const r = spawnScript(f, flag);
    ok(r.status === 0, "scripts/" + f + " " + flag + " exited " + r.status + " (expected 0; stderr: " + String(r.stderr || "").trim().slice(0, 200) + ")");
    ok(/usage/i.test(r.stdout || ""), "scripts/" + f + " " + flag + " printed no usage text");
  });
  const u = spawnScript(f, "--no-such-flag-ci-test");
  ok(u.status !== null && u.status !== 0, "scripts/" + f + " --no-such-flag-ci-test exited " + u.status + " (expected a non-zero refusal, never a run)");
  ok(/unknown argument/i.test((u.stderr || "") + (u.stdout || "")), "scripts/" + f + " did not name the unknown argument: " + String(u.stderr || "").trim().slice(0, 200));
});
// SIL 12/7: each measuring tool refuses an output path inside the checkout before it reads anything (a snapshot is a copy of
// live rows; a run with the signed-in rows carries reasons read from offers) - nothing is written there
{
  const inside = path.join(ROOT, "docs", "ci-tools-refusal-probe.json");
  [["fierce-2027/snapshot-anon.js", ["--out", inside]],
   ["fierce-2027/measure-fill.js", ["--snap", inside, "--scenario", inside, "--out", path.join(ROOT, "docs", "ci-tools-refusal-probe")]],
   ["fierce-2027/s1-release-list.js", ["--snap", inside, "--id", "s9", "--from", "2027-01-01", "--json", inside]]].forEach(([f, argv]) => {
    const r = cp.spawnSync(process.execPath, [path.join(scriptsDir, f)].concat(argv), { cwd: ROOT, encoding: "utf8", timeout: 60000 });
    ok(r.status === 1 && /^refused: /m.test(r.stderr || ""), "scripts/" + f + " must refuse an output path inside the checkout (exit 1, 'refused: ...'): exit " + r.status + ", " + String(r.stderr || "").trim().slice(0, 160));
    ok(!fs.existsSync(inside), "scripts/" + f + " wrote inside the checkout");
  });
}
// DAV 2103 (b): ... and inside ANY other git checkout - a temp folder holding a .git entry stands in for one, the output two
// folders below it (the walk up must find it); nothing is written there
{
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-ci-other-checkout-"));
  fs.mkdirSync(path.join(other, ".git"));
  const deep = path.join(other, "a", "b");
  const target = path.join(deep, "probe.json");
  [["fierce-2027/snapshot-anon.js", ["--out", target]],
   ["fierce-2027/measure-fill.js", ["--snap", target, "--scenario", target, "--out", path.join(deep, "out-probe")]],
   ["fierce-2027/s1-release-list.js", ["--snap", target, "--id", "s9", "--from", "2027-01-01", "--json", target]]].forEach(([f, argv]) => {
    const r = cp.spawnSync(process.execPath, [path.join(scriptsDir, f)].concat(argv), { cwd: ROOT, encoding: "utf8", timeout: 60000 });
    ok(r.status === 1 && /^refused: .*inside a git checkout/m.test(r.stderr || ""), "scripts/" + f + " must refuse an output path inside another git checkout (exit 1, 'refused: ... inside a git checkout'): exit " + r.status + ", " + String(r.stderr || "").trim().slice(0, 160));
    ok(!fs.existsSync(deep), "scripts/" + f + " wrote inside another git checkout");
  });
  fs.rmSync(other, { recursive: true, force: true });
}
// SIL 12/7 (night): an output that IS one of the inputs is refused before anything is read (an --out named like its
// scenario wrote over it), and DAV 2103 (a): snapshot-anon's empty-read refusal, and measure-fill's over-the-soft-limit text
{
  const free = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-ci-tools-free-"));
  const mf = require(path.join(scriptsDir, "fierce-2027", "measure-fill.js"));
  const sa = require(path.join(scriptsDir, "fierce-2027", "snapshot-anon.js"));
  if (mf.insideCheckout(path.join(free, "x.json"))) {
    console.log("SKIP (loud): the temp folder " + free + " sits inside a git checkout here, so the input-overwrite probes cannot run - they run in CI");
  } else {
    const sc = path.join(free, "sc.json"), body = JSON.stringify({ name: "ci probe", today: "2027-01-01", start: "2027-01-04", end: "2027-01-10" });
    fs.writeFileSync(sc, body);
    [["--out", path.join(free, "sc")], ["--out", path.join(free, "snap")]].forEach((outArg) => {
      const r = cp.spawnSync(process.execPath, [path.join(scriptsDir, "fierce-2027", "measure-fill.js"), "--snap", path.join(free, "snap.json"), "--scenario", sc].concat(outArg), { cwd: ROOT, encoding: "utf8", timeout: 60000 });
      ok(r.status === 1 && /^refused: .*over an input/m.test(r.stderr || ""), "measure-fill.js must refuse --out " + outArg[1] + " (its .json is an input): exit " + r.status + ", " + String(r.stderr || "").trim().slice(0, 160));
    });
    ok(fs.readFileSync(sc, "utf8") === body, "measure-fill.js wrote over its scenario");
    ok(!fs.existsSync(path.join(free, "snap.json")), "measure-fill.js created the snapshot path it refused");
    const snapF = path.join(free, "s1snap.json"), snapBody = JSON.stringify({ readAt: "x", dayRows: [] });
    fs.writeFileSync(snapF, snapBody);
    const r2 = cp.spawnSync(process.execPath, [path.join(scriptsDir, "fierce-2027", "s1-release-list.js"), "--snap", snapF, "--id", "s9", "--from", "2027-01-01", "--json", snapF], { cwd: ROOT, encoding: "utf8", timeout: 60000 });
    ok(r2.status === 1 && /^refused: .*the snapshot itself/m.test(r2.stderr || ""), "s1-release-list.js must refuse --json equal to --snap: exit " + r2.status + ", " + String(r2.stderr || "").trim().slice(0, 160));
    ok(fs.readFileSync(snapF, "utf8") === snapBody, "s1-release-list.js wrote over its snapshot");
  }
  fs.rmSync(free, { recursive: true, force: true });
  const throwsWith = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(String(e && e.message)); } };
  ok(throwsWith(() => sa.checkSnap({ blob: [], dayRows: [{ day: "2027-01-04" }] }), /'main' read no row/), "snapshot-anon checkSnap must refuse an empty blob read");
  ok(throwsWith(() => sa.checkSnap({ blob: [{ data: {} }], dayRows: [] }), /schedule_days read no row/), "snapshot-anon checkSnap must refuse an empty schedule_days read (DAV 2103 (a))");
  ok(throwsWith(() => sa.checkSnap({ blob: [{ data: {} }] }), /schedule_days read no row/), "snapshot-anon checkSnap must refuse a missing schedule_days list");
  ok(!throwsWith(() => sa.checkSnap({ blob: [{ data: {} }], dayRows: [{ day: "2027-01-04" }] }), /./), "snapshot-anon checkSnap must pass a read with a blob row and a schedule_days row");
  ok(mf.overSoftText({ day: "2027-01-15", id: "t1", month: "2027-01", count: 8, limit: 7 }, { t1: "Testa" }) === "2027-01-15 Testa 8 (limit 7)", "measure-fill overSoftText prints the day, the name, the count and the limit (it printed '#undefined' before 12/7 night)");
  ok(mf.overSoftText({ day: "2027-01-15", id: "t2", count: 7.5, limit: 7 }, {}) === "2027-01-15 t2 7.5 (limit 7)", "measure-fill overSoftText falls back to the id and keeps a half day's count");
}
ok(docsSnapshot() === docsBefore, "a --help / unknown-flag run of a script created or modified a file under docs/");
// rebase follow-up 9/23 (review, minor): the one SHELL script under scripts/ honours the same contract without being
// run here (it probes the live project): its --help / unknown-argument arm sits BEFORE `set -u`, the config.js read
// and the first curl, so `bash scripts/verify-rls.sh --help` prints usage and exits 0 with no request made.
const shFiles = fs.readdirSync(scriptsDir).filter(f => /\.sh$/.test(f)).sort();
ok(JSON.stringify(shFiles) === JSON.stringify(["verify-rls.sh"]), "expected scripts/verify-rls.sh to be the only shell script under scripts/ (a new one needs the same --help arm and a pin here), found: " + shFiles.join(", "));
const vrCode = read("scripts/verify-rls.sh").split("\n").filter(l => !/^\s*#/.test(l)).join("\n");
const vrHelp = vrCode.search(/-h\|--help\)\s*echo "usage: bash scripts\/verify-rls\.sh/);
const vrFirstRun = Math.min(...["set -u", "curl ", "grep -oE"].map(s => vrCode.indexOf(s)).filter(i => i >= 0));
ok(vrHelp >= 0, "scripts/verify-rls.sh has no `-h|--help) echo \"usage: bash scripts/verify-rls.sh ...\"` arm");
ok(vrHelp >= 0 && vrHelp < vrFirstRun, "the --help arm of scripts/verify-rls.sh must come before set -u / the config.js read / the first curl (arm at " + vrHelp + ", first run at " + vrFirstRun + ")");
ok(/\*\)\s*echo "unknown argument: \$1[^\n]*" >&2; exit 2;;/.test(vrCode), "scripts/verify-rls.sh must refuse an unknown argument with 'unknown argument: <arg>' on stderr and exit 2");
// the default --out of preview-generate.js is outside docs/ (a casual re-run can never clobber the committed record)
const pgSrc = read("scripts/preview-generate.js");
ok(/os\.tmpdir\(\)/.test(pgSrc) && !/path\.join\(REPO, "docs", `PREVIEW-/.test(pgSrc), "scripts/preview-generate.js must default --out to os.tmpdir(), never docs/PREVIEW-<range>.md");
flush("scripts --help contract");

// ---- 7. the deploy job: Node floor and the commit-back step (audit T2 / T3, 9/23) ----
const nodeVer = (yml.match(/node-version:\s*"(\d+)"/) || [])[1];
ok(nodeVer && Number(nodeVer) >= 22, "build.yml node-version must be 22 or newer (the Babel 8 engines floor is ^22.18.0 || >=24.11.0); found " + nodeVer);
const tNodeVer = (tyml.match(/node-version:\s*"(\d+)"/) || [])[1];
ok(tNodeVer === nodeVer, "test.yml node-version must equal build.yml's (" + nodeVer + "), found " + tNodeVer);
ok(/"engines"\s*:\s*\{\s*"node"\s*:\s*">=22\.18"/.test(read("package.json")), "package.json must declare engines.node >=22.18 (the same floor for a developer machine)");
// merge review 10/2: the build job has a timeout too - the commit step's 0) arm runs the chain a second time, and a hung
// suite would otherwise hold the non-cancelling build-<ref> concurrency group (every later deploy) for the 6 h default.
const bTimeout = Number((ymlCode.slice(ymlCode.indexOf("\njobs:")).match(/^ {4}timeout-minutes:\s*(\d+)\s*$/m) || [])[1]);
ok(bTimeout >= 10 && bTimeout <= 60, "build.yml's build job must set `timeout-minutes:` between 10 and 60 (found " + bTimeout + ")");
const commitStep = stepBlocks.find(b => /name:\s*Commit built files/.test(b)) || "";
ok(commitStep.length > 0, "no 'Commit built files' step in build.yml");
// pins moved deliberately 12/6 (the render check's PR - SEC 1446 ask 1): the push left the commit step for a step of its own,
// the only one that holds the write token. The commit step still fetches origin/main and commits; it pushes nothing and
// leaves a marker when it committed; "Push the build", after it, pushes that commit - git only, the token in its env alone.
const pushStep = stepBlocks.find(b => /name:\s*Push the build/.test(b)) || "";
const commitCode = commitStep.split("\n").filter(l => !/^\s*#/.test(l)).join("\n"), pushCode = pushStep.split("\n").filter(l => !/^\s*#/.test(l)).join("\n");
ok(/git fetch(?: --quiet)? origin main/.test(commitStep) && !/git push/.test(commitCode) && /git commit -m [^\n]*\n\s*(?:#[^\n]*\n\s*)?touch "\$RUNNER_TEMP\/silvis-push-needed"/.test(commitStep), "the commit step must fetch origin/main, push nothing, and touch $RUNNER_TEMP/silvis-push-needed right after its git commit");
ok(pushStep.length > 0 && ymlCode.indexOf("name: Push the build") > ymlCode.indexOf("name: Commit built files"), "a 'Push the build' step must follow 'Commit built files'");
ok(/if \[ ! -f "\$RUNNER_TEMP\/silvis-push-needed" \]; then echo "Nothing to push\."; exit 0; fi/.test(pushCode) && /git -c http\.https:\/\/github\.com\/\.extraheader="AUTHORIZATION: basic \$auth" push origin HEAD:main \|\| \{ echo "::error::[^\n]*workflow_dispatch[^\n]*"; exit 1; \}/.test(pushCode), "the push step pushes only when the commit step left its marker, with the token as a one-command header, and a rejected push fails with an ::error:: naming the workflow_dispatch recovery");
ok(/echo "::add-mask::\$auth"/.test(pushCode) && !/\b(npm|npx|node)\b/.test(pushCode.split("run: |")[1] || ""), "the push step masks the header in the log and runs no npm, npx or node - git only");
ok((yml.match(/secrets\.GITHUB_TOKEN|github\.token/g) || []).length === 1 && /env:\s*\n\s+GITHUB_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/.test(pushStep), "the write token appears once in build.yml: the push step's env (no other step holds it)");
ok(/name: Checkout\s*\n\s+uses: actions\/checkout@\S+[^\n]*\n\s+with:[ \t]*\n\s+persist-credentials: false[ \t]*$/m.test(ymlCode), "build.yml's checkout must set `with: persist-credentials: false` (no write token in .git/config while third-party code runs)");
ok(/run:\s*npm ci --no-audit --no-fund --ignore-scripts\s*$/m.test(ymlCode), "build.yml's npm ci must run with --ignore-scripts (no package's install script runs in the job)");
ok(/scripts\/ci-watched-paths\.js/.test(commitStep) && /git reset --hard(?: --quiet)? origin\/main/.test(commitStep), "the commit step must ask scripts/ci-watched-paths.js whether main's move is watched and rebuild on top of origin/main when it is not");
ok(!/git pull --rebase/.test(yml.split("\n").filter(l => !/^\s*#/.test(l)).join("\n")), "build.yml must never `git pull --rebase` a compiled index.html over a changed source (a comment may say why not)");
ok(/::error::/.test(commitStep) && /workflow_dispatch/.test(commitStep), "the commit step's failures must print an ::error:: naming the workflow_dispatch recovery");
// the render check (12/6 - SEC 1410 #2; SEC 1446's GO): after the build and before the commit, Chromium from the lockfile's
// playwright, the check and its self-test; the 0) arm checks its rebuilt page before anything is added; playwright is an
// exact devDependency (the lockfile pins carry its integrity)
{
  const at = (s) => ymlCode.indexOf(s);
  const iChrome = at("run: npx --no-install playwright install --with-deps chromium"), iCheck = at("run: node scripts/render-check.mjs\n"), iSelf = at("run: node scripts/render-check.mjs --self-test"), iBuild = at("run: node build.js"), iCommit = at("name: Commit built files");
  ok(iBuild > 0 && iChrome > iBuild && iCheck > iChrome && iSelf > iCheck && iCommit > iSelf, "build.yml must install Chromium (npx --no-install playwright), run scripts/render-check.mjs and then its --self-test after `node build.js` and before 'Commit built files' (" + [iBuild, iChrome, iCheck, iSelf, iCommit].join(", ") + ")");
  const zero = (commitStep.split(/^\s*0\)\s*$/m)[1] || "").split(/^\s*1\)\s*$/m)[0];
  ok(/node build\.js\n\s*node scripts\/render-check\.mjs \|\| \{ echo "::error::[^\n]*"; exit 1; \}/.test(zero), "the commit step's 0) arm must run `node scripts/render-check.mjs || { echo \"::error::...\"; exit 1; }` right after its rebuild");
  ok(commitStep.indexOf("node scripts/render-check.mjs") < commitStep.indexOf("git add index-source.html index.html version.json"), "the 0) arm's render check comes before the commit step adds the built files");
  ok(/^\d+\.\d+\.\d+$/.test(String((pkg.devDependencies || {}).playwright || "")), "package.json pins playwright as an exact devDependency (found " + JSON.stringify((pkg.devDependencies || {}).playwright) + ")");
  const rc = read("scripts/render-check.mjs");
  ok(rc.includes('serviceWorkers: "block"') && rc.includes("ctx.routeWebSocket(/.*/, (ws) => { ws.close(); })") && rc.includes('return route.abort("blockedbyclient");') && rc.includes('const APP = "https://fkhan628.github.io/Silvis-Call-Schedule/";') && rc.includes('const DB_HOST = "bzhsroegtagqhutbnsrp.supabase.co";'), "scripts/render-check.mjs answers only the app folder and the database host (fixtures), closes the Realtime socket, aborts every other host and blocks service workers");
  ok(!/route\.continue\(|route\.fetch\(/.test(rc), "scripts/render-check.mjs never passes a request through to a live host (no route.continue / route.fetch)");
}
// review 9/23 (major): the matcher's exit code is captured and switched on - 0 rebuild, 1 step aside, anything
// else (usage / parse error, node missing) FAILS the step. `set -e` ignores a command inside an `if`, and an
// `if ... || node scripts/ci-watched-paths.js` would read a matcher crash as "watched": a green run, nothing pushed.
ok(!/if \[[^\n]*\|\|\s*node scripts\/ci-watched-paths\.js/.test(commitStep), "the commit step must not call scripts/ci-watched-paths.js inside an `if ... ||` condition (every non-zero exit would read as 'watched')");
ok(/node scripts\/ci-watched-paths\.js [^\n]*\|\|\s*rc=\$\?/.test(commitStep) && /case\s+"?\$rc"?\s+in/.test(commitStep), "the commit step must capture the matcher's exit code (`|| rc=$?`) and `case \"$rc\" in` on it");
const rcCases = (commitStep.match(/^\s*(0|1|\*)\)\s*$/gm) || []).map(s => s.trim());
ok(JSON.stringify(rcCases) === JSON.stringify(["0)", "1)", "*)"]), "the case needs exactly the three arms 0) rebuild / 1) step aside / *) fail, found " + JSON.stringify(rcCases));
const starArm = commitStep.split(/^\s*\*\)\s*$/m)[1] || "";
ok(/::error::[^\n]*ci-watched-paths\.js[^\n]*exit \$rc/.test(starArm) && /^\s*exit 1\s*$/m.test(starArm.split("esac")[0]), "the *) arm must print ::error:: naming ci-watched-paths.js and the exit code, then exit 1 (never the ::notice:: + exit 0 of the step-aside arm)");
// the matcher reads the SAME paths filter this file parses (WP is required in section 2)
let wpGlobs = null;
try { wpGlobs = WP.watchedGlobs(yml); } catch (e) { wpGlobs = "throws: " + e.message; }
ok(JSON.stringify(wpGlobs) === JSON.stringify(filter), "scripts/ci-watched-paths.js reads the same paths filter as this test, got " + JSON.stringify(wpGlobs));
// merge review 10/2: the matcher never under-reads the filter. A list entry it cannot read (unquoted, single-quoted)
// makes watchedGlobs throw and main exit 2 - never "none watched" for a path GitHub watches - and a column-0 comment
// inside the list does not end it.
const ymlWith = (entry) => "on:\n  push:\n    paths:\n      # c\n      - \"index-source.html\"\n" + entry + "\n      - \"rules.js\"\n  workflow_dispatch: {}\n";
const globsOrErr = (y) => { try { return WP.watchedGlobs(y); } catch (e) { return "ERR"; } };
ok(globsOrErr(ymlWith("      - docs/**")) === "ERR" && globsOrErr(ymlWith("      - 'test/**'")) === "ERR" && globsOrErr(ymlWith("      - test/**  # x")) === "ERR", "scripts/ci-watched-paths.js watchedGlobs must throw on an unquoted or single-quoted `paths:` entry");
ok(JSON.stringify(globsOrErr(ymlWith("# a column-0 comment"))) === JSON.stringify(["index-source.html", "rules.js"]) && JSON.stringify(globsOrErr(ymlWith("      - \"docs/**\"  # trailing"))) === JSON.stringify(["index-source.html", "docs/**", "rules.js"]), "scripts/ci-watched-paths.js watchedGlobs reads past a column-0 comment and keeps a trailing-comment entry");
{
  const errOut = console.error, logOut = console.log; console.error = () => {}; console.log = () => {};
  let rcBad, rcGood;
  try {
    rcBad = WP.main(["docs/x.md"], { readWorkflow: () => ymlWith("      - docs/**") });
    rcGood = WP.main(["docs/x.md"], { readWorkflow: () => ymlWith("      - \"docs/**\"") });
  } finally { console.error = errOut; console.log = logOut; }
  ok(rcBad === 2, "ci-watched-paths main must exit 2 on a filter with an unreadable entry (GitHub would watch `docs/**`; 'none watched' would rebuild over a move that queued its own run), got " + rcBad);
  ok(rcGood === 1, "ci-watched-paths main with an injected readable filter reports the watched path (exit 1), got " + rcGood);
}
// review 10/2 of Do first 10: (1) the matcher reads the filter AS OF origin/main - GitHub judged the push that moved
// main with the filter in the pushed commit, not the one this run checked out (a move that edits the filter would
// otherwise step aside for a run that was never queued: a green run, nothing deployed); (2) the rebuild arm re-runs
// the whole chain on origin/main after the reset and before the bump - the move may carry a test, fixture or seed
// change that fails against the runtime about to deploy, and test.yml's run of that push does not gate this deploy.
ok(/node scripts\/ci-watched-paths\.js --ref=origin\/main \$changed \|\| rc=\$\?/.test(commitStep), "the commit step must call `node scripts/ci-watched-paths.js --ref=origin/main $changed || rc=$?` (the filter of the pushed commit decides)");
const zeroArm = (commitStep.split(/^\s*0\)\s*$/m)[1] || "").split(/^\s*1\)\s*$/m)[0];
const zReset = zeroArm.search(/git reset --hard(?: --quiet)? origin\/main/), zTest = zeroArm.search(/^\s*EXPORTS_OFFLINE=1 npm test \|\| \{ echo "::error::[^\n]*"; exit 1; \}\s*$/m);
const zBump = zeroArm.indexOf("node bump-version.js"), zBuild = zeroArm.indexOf("node build.js");
ok(zReset >= 0 && zTest > zReset && zBump > zTest && zBuild > zBump, "the 0) arm must reset onto origin/main, then `EXPORTS_OFFLINE=1 npm test || { echo \"::error::...\"; exit 1; }`, then bump, then build (reset " + zReset + ", test " + zTest + ", bump " + zBump + ", build " + zBuild + ")");
const wpRun = (args) => cp.spawnSync(process.execPath, [path.join(ROOT, "scripts", "ci-watched-paths.js")].concat(args), { cwd: ROOT, encoding: "utf8" });
const wr1 = wpRun(["--ref=HEAD", "index-source.html", "docs/x.md"]), wr0 = wpRun(["--ref=HEAD", "docs/x.md", "test/rules.test.js"]);
ok(wr1.status === 1 && String(wr1.stdout).trim() === "index-source.html", "ci-watched-paths.js --ref=HEAD must report the watched index-source.html (exit 1), got exit " + wr1.status + " " + JSON.stringify(String(wr1.stdout || "") + String(wr1.stderr || "")));
ok(wr0.status === 0 && String(wr0.stdout).trim() === "", "ci-watched-paths.js --ref=HEAD must exit 0 on unwatched paths only, got exit " + wr0.status + " " + JSON.stringify(String(wr0.stderr || "")));
[["--ref=no-such-ref-ci-test"], ["--ref=-p"], ["--ref="]].forEach(a => { const r = wpRun(a.concat(["index-source.html"])); ok(r.status === 2, "ci-watched-paths.js " + a[0] + " must exit 2 (an unreadable filter is never 'none watched' or 'watched'), got " + r.status); });
// Do first 10: tests, fixtures, the seed adapter, the seed and the edge-function sources joined the unwatched set.
const unwatchedSample = ["docs/PUBLISH-x.md", "sql/schema.sql", "scripts/day-edit.js", "edge-functions/x/index.ts", "README.md",
  "test/rules.test.js", "test/fixtures/x/y.json", "test/seed-adapter.js", "docs/silvis-seed.json",
  "edge-functions/daily-reminder/index.ts", "edge-functions/send-notification/index.ts", ".github/workflows/test.yml"];
ok(WP.watchedOf(unwatchedSample, filter).length === 0, "tests / docs / sql / scripts / edge-function / workflow paths are unwatched (a push there is no deploy and queues no build run): " + JSON.stringify(WP.watchedOf(unwatchedSample, filter)));
const watchedSample = ["index-source.html", "rules.js", "vendor/x/y.js", "package.json", "package-lock.json", "manifest.json", "index.html", "version.json"];
ok(JSON.stringify(WP.watchedOf(watchedSample, filter)) === JSON.stringify(watchedSample), "watched paths match and ** crosses directories: " + JSON.stringify(WP.watchedOf(watchedSample, filter)));
ok(WP.watchedOf(["vendorX.js", "rules.jsx", "xindex-source.html", "test/rules.js", "docs/config.js"], filter).length === 0, "globs are anchored and '.' is literal");
flush("deploy job pins");

// ---- 8. supply chain (Prompt 16 B8): vendored libraries, the CSP, the lockfile, pinned actions ----
// React, ReactDOM and supabase-js are served from vendor/ - the exact bytes the npm registry publishes for the
// versions below, so a CDN outage, a CDN compromise or an unpinned "latest" can no longer change what the app
// runs. The hashes here are the deploy gate; vendor/README.md is the record. Bumping a library = replace the
// file, re-hash it, update this table and the README row together (the loader names stay).
const crypto = require("crypto");
const sha256hex = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const sha256src = (text) => "'sha256-" + crypto.createHash("sha256").update(text, "utf8").digest("base64") + "'";
const VENDORED = [
  { file: "vendor/react.production.min.js", version: "18.3.1", sha256: "d949f1c3687aedadcedac85261865f29b17cd273997e7f6b2bfc53b2f9d4c4dd" },
  { file: "vendor/react-dom.production.min.js", version: "18.3.1", sha256: "35f4f974f4b2bcd44da73963347f8952e341f83909e4498227d4e26b98f66f0d" },
  { file: "vendor/supabase.js", version: "2.117.1", sha256: "dff1e545f4f35bd42895cd6f46431e56137dd13031e46a9759c446447c11a567" },
];
const vendorReadme = fs.existsSync(path.join(ROOT, "vendor", "README.md")) ? read("vendor/README.md") : "";
ok(vendorReadme.length > 0, "vendor/README.md is missing (the record of every vendored file's source URL, version and sha256)");
VENDORED.forEach(v => {
  const p = path.join(ROOT, v.file);
  ok(fs.existsSync(p), v.file + " is missing");
  if (fs.existsSync(p)) {
    const bytes = fs.readFileSync(p);
    ok(sha256hex(bytes) === v.sha256, v.file + " sha256 is " + sha256hex(bytes) + ", expected " + v.sha256 + " (version " + v.version + ")");
    ok(bytes.indexOf("\r") === -1, v.file + " carries CR bytes (an eol conversion changed the vendored bytes; vendor/** is -text in .gitattributes)");
  }
  const row = vendorReadme.split("\n").find(l => l.includes(v.file.replace(/^vendor\//, "")) && l.includes(v.sha256));
  ok(!!row && row.includes(v.version) && /https:\/\/registry\.npmjs\.org\//.test(row), "vendor/README.md has no row naming " + v.file + " with version " + v.version + ", its registry.npmjs.org source URL and sha256 " + v.sha256);
});
ok(/^vendor\/\*\*\s+-text\s*$/m.test(read(".gitattributes")), ".gitattributes must mark `vendor/** -text` (vendored bytes are never eol-converted, so the sha256 pins hold on every OS)");
ok(!fs.existsSync(path.join(ROOT, "vendor", "babel.min.js")) && !/babel(\.min)?\.js|@babel\/standalone/.test(idx), "Babel standalone must not be vendored or loaded at runtime (build.js transpiles; the served index.html carries no Babel)");
ok(filter.includes("vendor/**"), "build.yml's paths filter must watch vendor/** (a library bump must run the suites and bump APP_VERSION so cache-busted clients refetch)");
flush("vendored libraries");

// The CSP meta in index-source.html carries a token that build.js replaces with the sha256 of every inline script
// it emits (the APP_VERSION script, the loader, the transpiled app): a hash list, never 'unsafe-inline' for scripts.
const CSP_TOKEN = "__CSP_SCRIPT_HASHES__";
const cspOf = (html) => (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/) || [])[1] || "";
const directivesOf = (csp) => Object.fromEntries(csp.split(";").map(s => s.trim()).filter(Boolean).map(s => { const [k, ...v] = s.split(/\s+/); return [k, v]; }));
const srcCsp = cspOf(idx);
ok(srcCsp.length > 0, "index-source.html has no <meta http-equiv=\"Content-Security-Policy\" content=\"...\"> in <head>");
ok(srcCsp.length > 0 && idx.indexOf('<meta http-equiv="Content-Security-Policy"') < idx.indexOf("<script"), "the CSP meta must come before the first <script> (a meta policy governs only what follows it)");
ok(idx.split(CSP_TOKEN).length === 2, "index-source.html must carry the " + CSP_TOKEN + " token exactly once (inside the CSP meta's script-src)");
const srcDirectives = directivesOf(srcCsp);
const expectDirective = (name, values) => { const have = srcDirectives[name] || null; ok(!!have, "CSP lacks " + name); if (have) values.forEach(v => ok(have.includes(v), "CSP " + name + " lacks " + v + " (have: " + have.join(" ") + ")")); };
expectDirective("default-src", ["'self'"]);
expectDirective("script-src", ["'self'", CSP_TOKEN]);
expectDirective("style-src", ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"]);
expectDirective("img-src", ["'self'", "data:", "blob:"]);
expectDirective("connect-src", ["'self'", "https://bzhsroegtagqhutbnsrp.supabase.co", "wss://bzhsroegtagqhutbnsrp.supabase.co", "https://xqongyahdnkozqunpwmu.supabase.co"]);
expectDirective("font-src", ["'self'", "data:", "https://fonts.gstatic.com"]);
expectDirective("object-src", ["'none'"]);
expectDirective("base-uri", ["'self'"]);
expectDirective("form-action", ["'self'"]);
ok(!("frame-ancestors" in srcDirectives), "frame-ancestors is ignored in a <meta> policy (every browser logs a warning); it must not be in the meta");
["'unsafe-inline'", "'unsafe-eval'", "'unsafe-hashes'", "http:", "https:", "*", "data:", "blob:"].forEach(v => ok(!(srcDirectives["script-src"] || []).includes(v), "script-src must not allow " + v));
(srcDirectives["connect-src"] || []).forEach(v => ok(/^('self'|https:\/\/[a-z]+\.supabase\.co|wss:\/\/[a-z]+\.supabase\.co)$/.test(v), "connect-src entry outside the two Supabase projects: " + v));
// no CDN script left in the source; the loader serves the vendored trio first, config.js right after
const idxNoComments = idx.replace(/<!--[\s\S]*?-->/g, "");
ok(!/<script[^>]+src="https?:\/\//.test(idx), "index-source.html still loads a script from a remote origin");
ok(!/unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/.test(idxNoComments), "index-source.html still names a CDN host (unpkg / jsdelivr / cdnjs)");
ok(!/<script type="module">/.test(idx), "index-source.html still carries the <script type=\"module\"> SDK import");
// pin moved deliberately 10/13: Prompt 31 Part B appends call-totals.js, LAST - after helpers.js (fmt / parse / addD,
// which the ported counter reuses) and east-feed.js. Moved again ON PURPOSE 12/6 (S2): generator.js and importer.js
// load on demand; the built page keeps only the vendored trio here and carries the six modules inline (below).
ok(idx.includes("['vendor/react.production.min.js','vendor/react-dom.production.min.js','vendor/supabase.js','config.js','helpers.js','rules.js','east-feed.js','app-styles.js','call-totals.js']"), "the ?v=APP_VERSION loader list must start with the vendored trio (React, ReactDOM, supabase-js, in that order) followed by config.js, and end with call-totals.js");
// config.js: the UMD declares a non-configurable `var supabase` global; config.js captures it into window._supabaseSDK
// before its own `var supabase` REST wrapper takes the name (a `const` would be a SyntaxError against the UMD's var).
const cfg = read("config.js");
ok(/^var supabase = \{$/m.test(cfg) && !/^const supabase = \{$/m.test(cfg), "config.js must declare the REST wrapper as `var supabase = {` (the vendored UMD's `var supabase` global makes a `const` a SyntaxError)");
const capAt = cfg.indexOf("window._supabaseSDK = { createClient: sdk.createClient };");
ok(capAt > 0 && capAt < cfg.indexOf("var supabase = {"), "config.js must capture window.supabase.createClient into window._supabaseSDK BEFORE `var supabase = {` takes the global name");
// the printable popup (helpers.js buildPrintableCalendarHTML) inherits this policy: its ONE inline script is pinned by a static hash
const H = require(path.join(ROOT, "helpers.js"));
const printable = H.buildPrintableCalendarHTML({ startYear: 2026, startMonth: 9, numMonths: 1, schedule: {}, roster: [], holidays: [], vacations: [] });
const printScripts = Array.from(printable.matchAll(/<script>([\s\S]*?)<\/script>/g)).map(m => m[1]);
ok(printScripts.length === 1, "the printable page must carry exactly one inline <script> (the toolbar), found " + printScripts.length);
ok(!/\son(click|load)=/.test(printable), "the printable page must not use inline event handlers (they would need 'unsafe-hashes'; the toolbar script is hashed instead)");
const printHash = printScripts.length === 1 ? sha256src(printScripts[0]) : null;
ok(!!printHash && (srcDirectives["script-src"] || []).includes(printHash), "script-src must carry the printable toolbar script's hash " + printHash + " (helpers.js buildPrintableCalendarHTML changed? re-hash the script and update the meta)");
flush("CSP meta (source)");

// Build to a scratch file and check the emitted policy against the emitted inline scripts byte for byte.
{
  const tmpOut = path.join(os.tmpdir(), "silvis-ci-test-build-" + process.pid + ".html");
  const b = cp.spawnSync(process.execPath, [path.join(ROOT, "build.js"), "index-source.html", tmpOut], { cwd: ROOT, encoding: "utf8", timeout: 180000 });
  ok(b.status === 0, "build.js exited " + b.status + ": " + String(b.stderr || "").trim().slice(0, 300));
  if (b.status === 0) {
    const built = fs.readFileSync(tmpOut, "utf8");
    const builtCsp = cspOf(built);
    ok(builtCsp.length > 0 && !builtCsp.includes(CSP_TOKEN), "the built page still carries the " + CSP_TOKEN + " token");
    const inline = Array.from(built.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)).filter(m => !/\bsrc=/.test(m[1])).map(m => m[2]);
    // (moved ON PURPOSE 12/6, S2: 3 -> 9 - the six plain-JS modules ride inline after the loader, build.js INLINE_MODULES)
    ok(inline.length === 9, "the built page must carry exactly 9 inline scripts (APP_VERSION, loader, the six S2 modules, transpiled app), found " + inline.length);
    const want = inline.map(sha256src);
    const have = directivesOf(builtCsp)["script-src"] || [];
    want.forEach((h, i) => ok(have.includes(h), "built script-src lacks the hash of inline script #" + (i + 1) + " " + h + " (have: " + have.join(" ") + ")"));
    ok(have.filter(h => /^'sha256-/.test(h)).length === want.length + 1, "built script-src must carry exactly the 9 page hashes + the printable toolbar hash, found " + have.filter(h => /^'sha256-/.test(h)).length);
    ok(!/<script[^>]+src="https?:\/\//.test(built), "the built page still loads a remote script");
    // S2 (12/6, SEC 1410 #6; the plan SIL 1654): the six plain-JS modules ride INSIDE the page, comment-free, right after the
    // loader, which keeps only the vendored trio; generator.js and importer.js are never inlined (the scheduler loads them).
    const BJ = require(path.join(ROOT, "build.js"));
    ok(JSON.stringify(BJ.INLINE_MODULES) === JSON.stringify(["config.js", "helpers.js", "rules.js", "east-feed.js", "app-styles.js", "call-totals.js"]) && JSON.stringify(BJ.ON_DEMAND_MODULES) === JSON.stringify(["generator.js", "importer.js"]), "build.js INLINE_MODULES / ON_DEMAND_MODULES changed - a deliberate change here, in index-source.html's loader and in the smoke's hash count");
    const builtLoader = (built.match(/\[('[^\]]+')\]\.forEach\(function\(f\) \{\s*document\.write\(/) || [])[1] || "";
    ok(builtLoader === "'vendor/react.production.min.js','vendor/react-dom.production.min.js','vendor/supabase.js'", "the built loader must name only the vendored trio, found " + builtLoader);
    BJ.ON_DEMAND_MODULES.concat(BJ.INLINE_MODULES).forEach(f => ok(!new RegExp("src=\"" + f.replace(/\./g, "\\.") + "|'" + f.replace(/\./g, "\\.") + "'").test(built), "the built page must not load " + f + " by URL (inline, or on demand from loadScriptOnce)"));
    // the six blocks are inline scripts #3..#8, in order, each exactly build.js's text of its source ...
    const modBlocks = inline.slice(2, 2 + BJ.INLINE_MODULES.length);
    BJ.INLINE_MODULES.forEach((f, i) => ok(modBlocks[i] === "\n" + BJ.inlineModuleText(read(f), f) + "\n  ", "inline script #" + (i + 3) + " must be " + f + " as build.js inlineModuleText writes it (comment-free, script-safe)"));
    // ... and, checked independently of that function, the SAME PROGRAM as its source: the two parse to one AST once
    // positions, comments and raw spellings are set aside - so a stripper that joined tokens, lost a line break ASI relies
    // on or touched a string would fail here even if build.js used it to write the page
    const babelCore = require("@babel/core");
    const astOf = (code) => { const drop = new Set(["start", "end", "loc", "range", "extra", "comments", "leadingComments", "trailingComments", "innerComments", "raw"]); const norm = (n) => Array.isArray(n) ? n.map(norm) : n && typeof n === "object" ? Object.fromEntries(Object.keys(n).filter(k => !drop.has(k)).map(k => [k, norm(n[k])])) : n; return JSON.stringify(norm(babelCore.parseSync(code, { babelrc: false, configFile: false, sourceType: "script" }).program)); };
    BJ.INLINE_MODULES.forEach((f, i) => { let same = false, why = ""; try { same = astOf(modBlocks[i] || "") === astOf(read(f)); } catch (e) { why = String(e && e.message || e).slice(0, 160); } ok(same, "inline " + f + " must parse to the same program as " + f + (why ? " (" + why + ")" : "")); });
    ok(modBlocks.every(t => !/<\/script|<!--/i.test(t)), "no inline module may carry `</script` or `<!--` (build.js scriptSafe)");
    ok(modBlocks.length === BJ.INLINE_MODULES.length && modBlocks.every(t => { try { return babelCore.parseSync(t, { babelrc: false, configFile: false, sourceType: "script" }).comments.length === 0; } catch (e) { return false; } }), "every inline module parses with no comment left in it");
    flush("S2 inline modules (built page)");
    ok(/__CSP_SCRIPT_HASHES__/.test(read("build.js")), "build.js does not fill the CSP token");
    // R3 (12/6, Davenport's release F model): the default build - CI's - takes scripts and workers from this app's folder, never
    // 'self' (the whole fkhan628.github.io origin, which serves Faraz's other Pages sites too); every other directive is the source's
    const APP_HOME = "https://fkhan628.github.io/Silvis-Call-Schedule/";
    const bd = directivesOf(builtCsp);
    ok((bd["script-src"] || [])[0] === APP_HOME && !(bd["script-src"] || []).includes("'self'"), "built script-src must start with the app folder " + APP_HOME + " and carry no 'self' (have: " + (bd["script-src"] || []).join(" ").slice(0, 120) + ")");
    ok(JSON.stringify(bd["worker-src"]) === JSON.stringify([APP_HOME, "blob:"]), "built worker-src must be the app folder and blob: (have: " + (bd["worker-src"] || []).join(" ") + ")");
    Object.keys(srcDirectives).filter((k) => k !== "script-src" && k !== "worker-src").forEach((k) => ok(JSON.stringify(bd[k]) === JSON.stringify(srcDirectives[k]), "built " + k + " must be the source's, unchanged"));
  }
  try { fs.unlinkSync(tmpOut); } catch (e) {}
}
// S2 (12/6): the comment stripper and the script-safe escape on small programs a wrong rule would break - each check is
// the mutant it kills (a comment removed with nothing between two tokens; a multi-line comment turned into a space; a
// "comment" cut out of a string, regex or template; a missing escape; an escape inside a tagged template's raw text).
{
  const BJ = require(path.join(ROOT, "build.js"));
  const vmS2 = require("vm");
  const runS2 = (code, expr) => { const c = vmS2.createContext({}); vmS2.runInContext(code, c); return vmS2.runInContext(expr, c); };
  const strip = (code) => BJ.stripComments(code, "t");
  ok(runS2(strip("var a = 1, b = 2; var r = a+/**/+b;"), "r") === 3, "a comment between two tokens becomes a space - they never join (a+/**/+b is a + +b, never a++b)");
  ok(runS2(strip("function f() { return/*\n*/1 } var r = f();"), "r") === undefined, "a comment that spans lines becomes a newline - the line break automatic semicolon insertion reads stays (return/*<newline>*/1 still returns undefined)");
  const s3 = strip("var s = '//x /* y */', t = /a\\/\\*b/.source; // gone\n/* gone */ var u = `/* t */`;");
  ok(runS2(s3, "s") === "//x /* y */" && runS2(s3, "t") === "a\\/\\*b" && runS2(s3, "u") === "/* t */" && !/gone/.test(s3), "a string, a regex and a template that hold // or /* keep them; the comments go");
  const e1 = BJ.scriptSafe('var s = "</script>";', "t");
  ok(!/<\/script/i.test(e1) && runS2(e1, "s") === "</script>", "`</script` in a string is written <\\/script - the same value");
  const e2 = BJ.scriptSafe("var s = `a</SCRIPT>b`;", "t");
  ok(!/<\/script/i.test(e2) && runS2(e2, "s") === "a</SCRIPT>b", "... in an untagged template's text too, whatever its case");
  const throwsS2 = (code) => { try { BJ.scriptSafe(code, "t"); return false; } catch (e) { return true; } };
  ok(throwsS2("var s = String.raw`</script>`;"), "`</script` in a tagged template's text fails the build (its raw text would change)");
  ok(throwsS2("var s = '<!--';"), "`<!--` anywhere fails the build");
  // DAV 1712's two planted cases: an escape the build cannot make safely must refuse the build, never write it
  ok(throwsS2("var r = /<!--/u;"), "`<!--` in a u-flag regex fails the build (`\\!` would be a SyntaxError there)");
  ok(throwsS2("var s = String.raw`a</script>b`;"), "`</script` in a String.raw template fails the build (the backslash would survive in its raw text)");
  const e3 = BJ.scriptSafe("var r = /<\\/script>/;", "t");
  ok(e3 === "var r = /<\\/script>/;" && runS2(e3, "r.test('</script>')") === true, "a regex holds `</script` only escaped (`<\\/script`, no `</` for the HTML parser) - it passes through unchanged");
  flush("S2 stripper and escape");
}
// R3: a build for a local serve (--local-csp, or CSP_LOCAL=1) keeps 'self' and says so; npm run smoke builds that way; CI's
// workflows never do; an unknown flag fails the build
{
  const tmpLocal = path.join(os.tmpdir(), "silvis-ci-test-build-local-" + process.pid + ".html");
  const bl = cp.spawnSync(process.execPath, [path.join(ROOT, "build.js"), "index-source.html", tmpLocal, "--local-csp"], { cwd: ROOT, encoding: "utf8", timeout: 180000 });
  ok(bl.status === 0 && /LOCAL SERVE BUILD \(--local-csp\)/.test(bl.stdout || ""), "build.js --local-csp exited " + bl.status + " or did not say it is a local-serve build");
  if (bl.status === 0) {
    const ld = directivesOf(cspOf(fs.readFileSync(tmpLocal, "utf8")));
    ok((ld["script-src"] || [])[0] === "'self'" && JSON.stringify(ld["worker-src"]) === JSON.stringify(["'self'", "blob:"]), "the local-serve build keeps 'self' for scripts and workers");
  }
  try { fs.unlinkSync(tmpLocal); } catch (e) {}
  const bad = cp.spawnSync(process.execPath, [path.join(ROOT, "build.js"), "index-source.html", path.join(os.tmpdir(), "silvis-ci-bad-" + process.pid + ".html"), "--locl-csp"], { cwd: ROOT, encoding: "utf8", timeout: 180000 });
  ok(bad.status !== 0 && /unknown build flag/.test((bad.stderr || "") + (bad.stdout || "")), "build.js refuses an unknown flag (a typo of --local-csp must not ship 'self')");
  try { fs.unlinkSync(path.join(os.tmpdir(), "silvis-ci-bad-" + process.pid + ".html")); } catch (e) {}
  ok(JSON.parse(read("package.json")).scripts.smoke === "node build.js --local-csp && node test/ui/smoke.mjs", "npm run smoke builds for its local serve (--local-csp)");
  // DAV's review of PR 10 (12/6): test:ui serves the same local page, so it builds the same way (else every script is refused at
  // 127.0.0.1 and the tempting "fix" is to loosen the CSP); and no other script builds without the flag and then serves locally
  const scriptsAll = JSON.parse(read("package.json")).scripts;
  ok(scriptsAll["test:ui"] === "node build.js --local-csp && node test/ui/smoke.mjs", "npm run test:ui builds for its local serve (--local-csp) like smoke");
  Object.entries(scriptsAll).filter(([, v]) => /test\/ui\/smoke\.mjs/.test(v)).forEach(([k, v]) => ok(/node build\.js --local-csp && /.test(v), "npm script " + k + " serves the smoke locally, so it must build with --local-csp: " + v));
  [".github/workflows/build.yml", ".github/workflows/test.yml"].forEach((wf) => { const t = read(wf); ok(!/--local-csp|CSP_LOCAL/.test(t), wf + " must never build with --local-csp / CSP_LOCAL (the deployed page names the app folder)"); });
}
flush("CSP meta (built)");

// The lockfile is tracked and CI installs from it; the two actions are pinned to a full commit SHA; permissions are explicit.
const gitignore = read(".gitignore").split("\n").filter(l => l.trim() && !/^\s*#/.test(l)).map(l => l.trim());
ok(!gitignore.includes("package-lock.json"), ".gitignore must not ignore package-lock.json (CI runs npm ci against the committed lockfile)");
ok(gitignore.includes("edge-functions/deployed-backup-*/"), ".gitignore must ignore edge-functions/deployed-backup-*/ (local pre-deploy backups of the live function sources)");
// visible to git = present and not ignored (an intent-to-add or a not-yet-committed lockfile in a review worktree
// passes; a lockfile that .gitignore swallows never does). `git ls-files` confirms the commit once it lands.
ok(fs.existsSync(path.join(ROOT, "package-lock.json")), "package-lock.json is missing (run `npm install` once against the pinned package.json and commit it)");
const lockIgnored = cp.spawnSync("git", ["check-ignore", "-q", "package-lock.json"], { cwd: ROOT, encoding: "utf8" });
ok(lockIgnored.status === 1, "package-lock.json is ignored by git (check-ignore exit " + lockIgnored.status + ") - it must be committed");
const vendorIgnored = cp.spawnSync("git", ["check-ignore", "-q", "vendor/supabase.js"], { cwd: ROOT, encoding: "utf8" });
ok(vendorIgnored.status === 1, "vendor/ is ignored by git (check-ignore exit " + vendorIgnored.status + ") - the vendored files must be committed");
if (fs.existsSync(path.join(ROOT, "package-lock.json"))) {
  const lock = JSON.parse(read("package-lock.json"));
  ok(lock.lockfileVersion >= 2 && lock.packages && lock.packages[""], "package-lock.json is not a v2+/v3 lockfile with a root entry");
  const rootDev = ((lock.packages || {})[""] || {}).devDependencies || {};
  Object.entries(pkg.devDependencies).forEach(([n, v]) => ok(rootDev[n] === v, "package-lock.json root devDependencies." + n + " is " + rootDev[n] + ", package.json pins " + v + " (lockfile out of step - npm ci would refuse)"));
  Object.entries(pkg.devDependencies).forEach(([n, v]) => ok(((lock.packages || {})["node_modules/" + n] || {}).version === v, "package-lock.json resolves " + n + " to " + ((lock.packages || {})["node_modules/" + n] || {}).version + ", package.json pins " + v));
  // Every non-root entry must carry a registry `resolved` URL and a sha512 `integrity`: without them `npm ci` pins
  // versions only and verifies no tarball bytes (a lockfile generated over an existing node_modules comes out that
  // way - regenerate from a clean tree: rm -rf node_modules package-lock.json && npm install).
  const lockEntries = Object.entries(lock.packages || {}).filter(([k]) => k !== "");
  const noResolved = lockEntries.filter(([, v]) => !/^https:\/\/registry\.npmjs\.org\//.test(v.resolved || "")).map(([k]) => k);
  const noIntegrity = lockEntries.filter(([, v]) => !/^sha512-[A-Za-z0-9+/=]+$/.test(v.integrity || "")).map(([k]) => k);
  ok(lockEntries.length > 0, "package-lock.json lists no packages");
  ok(noResolved.length === 0, "package-lock.json: " + noResolved.length + "/" + lockEntries.length + " entries lack a https://registry.npmjs.org/ `resolved` URL (npm ci would verify nothing), e.g. " + noResolved.slice(0, 3).join(", "));
  ok(noIntegrity.length === 0, "package-lock.json: " + noIntegrity.length + "/" + lockEntries.length + " entries lack a sha512 `integrity` hash (npm ci would verify nothing), e.g. " + noIntegrity.slice(0, 3).join(", "));
}
const installStep = stepBlocks.find(b => /name:\s*Install build deps/.test(b)) || "";
ok(/run:\s*npm ci\b/.test(installStep) && !/npm install/.test(installStep.split("\n").filter(l => !/^\s*#/.test(l)).join("\n")), "build.yml's install step must run `npm ci` (never npm install) against the committed lockfile");
const uses = Array.from(yml.matchAll(/^\s*uses:\s*(\S+)\s*(#.*)?$/gm)).map(m => ({ ref: m[1], comment: (m[2] || "").trim() }));
ok(uses.length === 2, "build.yml must use exactly two actions (checkout, setup-node), found " + uses.map(u => u.ref).join(", "));
const PINNED = { "actions/checkout": "11d5960a326750d5838078e36cf38b85af677262", "actions/setup-node": "49933ea5288caeca8642d1e84afbd3f7d6820020" };
uses.forEach(u => {
  const [name, sha] = u.ref.split("@");
  ok(PINNED[name] !== undefined, "unexpected action " + u.ref);
  ok(/^[0-9a-f]{40}$/.test(sha || ""), u.ref + " is not pinned to a full 40-hex commit SHA");
  ok(sha === PINNED[name], u.ref + " is pinned to a SHA this test does not know (tag v4 of " + name + " = v4.4.0 = " + PINNED[name] + " on 2026-09-23; a deliberate bump updates both)");
  ok(/^#\s*v4\b/.test(u.comment), u.ref + " needs a trailing `# v4` comment naming the tag it pins");
});
// test.yml (Do first 10) uses the SAME two actions at the SAME SHAs - one table for both workflows, bumped together.
const tUses = Array.from(tymlCode.matchAll(/^\s*uses:\s*(\S+)\s*(#.*)?$/gm)).map(m => ({ ref: m[1], comment: (m[2] || "").trim() }));
ok(JSON.stringify(tUses.map(u => u.ref)) === JSON.stringify(uses.map(u => u.ref)), "test.yml must use exactly build.yml's two actions at the same SHAs, in order (checkout, setup-node); found " + tUses.map(u => u.ref).join(", "));
tUses.forEach(u => {
  const [name, sha] = u.ref.split("@");
  ok(PINNED[name] !== undefined && sha === PINNED[name], "test.yml: " + u.ref + " is not the pinned " + name + "@" + PINNED[name]);
});
ok(Array.from(tyml.matchAll(/^\s*uses:\s*\S+\s*(#.*)?$/gm)).every(m => /^#\s*v4\b/.test((m[1] || "").trim())), "test.yml: every `uses:` needs a trailing `# v4` comment naming the tag it pins");
const topPerms = yml.match(/^permissions:[ \t]*(.*)$/m);
ok(!!topPerms && /^\{\s*\}$/.test((topPerms[1] || "").trim()), "build.yml must set workflow-level `permissions: {}` (nothing by default; the job grants what it needs)");
const buildJob = yml.slice(yml.indexOf("\njobs:"));
const jobPermBlock = (buildJob.match(/^ {4}permissions:[ \t]*\n((?: {6}\S.*\n)+)/m) || [])[1] || "";
ok(jobPermBlock.trim() === "contents: write", "the build job's permissions block must be exactly `contents: write` (the commit-back push), found: " + JSON.stringify(jobPermBlock.trim()));
const gateYml = read(".github/workflows/ci-owned-files-gate.yml");
ok(/^permissions:\s*\n {2}contents: read\s*\n {2}pull-requests: read\s*$/m.test(gateYml), "ci-owned-files-gate.yml must declare `permissions:\\n  contents: read\\n  pull-requests: read`");
ok(!/uses:/.test(gateYml), "ci-owned-files-gate.yml uses no actions (nothing to pin); if one is added, pin it by SHA and add it here");
flush("lockfile / actions / permissions");

// ---- S1 of the improvement round (12/6, SEC 1410 #3): the schema suite's local opt-out never reaches CI ----
// test/schema.test.js skips its bash-run blocks under SCHEMA_SKIP_SCRIPTS=1 (a machine where starting a program is slow - Git
// Bash on Faraz's laptop). That run is not the gate, so no workflow and no package.json script may mention the flag, and the
// suite reads it once, skipping only on the exact value 1.
{
  const wfDir = ".github/workflows";
  const wfs = fs.readdirSync(path.join(ROOT, wfDir)).filter((f) => /\.ya?ml$/.test(f));
  ok(wfs.length >= 3, "the workflows are found (" + wfs.join(", ") + ")");
  wfs.forEach((f) => ok(!/SCHEMA_SKIP_SCRIPTS/.test(read(wfDir + "/" + f)), wfDir + "/" + f + " must not mention SCHEMA_SKIP_SCRIPTS - the bash-run blocks of test/schema.test.js are skipped only on a person's own machine"));
  ok(!/SCHEMA_SKIP_SCRIPTS/.test(JSON.stringify(pkg.scripts || {})), "package.json's scripts must not mention SCHEMA_SKIP_SCRIPTS");
  const sch = read("test/schema.test.js");
  ok(sch.split("process.env.SCHEMA_SKIP_SCRIPTS").length - 1 === 1 && sch.includes('const SKIP_SCRIPTS = process.env.SCHEMA_SKIP_SCRIPTS === "1"'), "test/schema.test.js reads SCHEMA_SKIP_SCRIPTS once, and skips only on the exact value 1");
  ok(sch.includes("NOT THE GATE"), "test/schema.test.js ends a skipping run by saying it is NOT THE GATE");
}
flush("schema's local opt-out");

console.log("ok " + N + " assertions (" + chain.length + " suites in the chain, " + filter.length + " paths in the filter, " + testSteps.length + " test steps)");
