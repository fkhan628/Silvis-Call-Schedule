// ─── 2b: a crash's first line, for the person's own client_versions row (SEC 1548; DAV 2134; SEC 2136) ───
// crashLine(err) → the ONE line a crash sends: "<name>: <message>", its first line only. The line lands in a table every
// scheduler reads, so secrets go first (SEC 2136: a JWT; the value after token= / access_token= / refresh_token= /
// apikey= / key= / "Bearer "; any unbroken base64 or hex run of 24 or more that holds a digit, so a long code name like
// getDerivedStateFromError stays readable), each as "[…]"; then e-mail addresses, phone numbers (10 digits or more, so
// a date is not one) and every digit run ("#"); the CRASH_LINE_MAX cap is last (characters, never half of one). A thrown
// non-Error is String(it); nothing (null, undefined, "") gives "".
const CRASH_LINE_MAX = 200;
function crashLine(err) {
  if (err === null || err === undefined) return "";
  let s = "";
  try {
    if (typeof err === "object" && typeof err.message === "string") s = (typeof err.name === "string" && err.name ? err.name : "Error") + ": " + err.message;
    else s = String(err);
  } catch (e) { return ""; } // an object whose toString throws: nothing to send
  s = String(s).split(/\r?\n|\r/)[0]
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[…]")
    .replace(/\b(access_token|refresh_token|token|apikey|key)=[^&\s"'<>]+/gi, "$1=[…]")
    .replace(/\bBearer\s+[^\s"'<>]+/gi, "Bearer […]")
    .replace(/(?=[A-Za-z0-9+\/_-]*\d)[A-Za-z0-9+\/_-]{24,}={0,2}/g, "[…]")
    .replace(/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[A-Za-z]{2,}/g, "[e-mail]")
    .replace(/\+?\d(?:[\s().-]*\d){9,}/g, "[phone]")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ").trim();
  if (s.length > CRASH_LINE_MAX) s = s.slice(0, CRASH_LINE_MAX).replace(/[\uD800-\uDBFF]$/, ""); // never half a character
  return s;
}
// crashFromApp(folder, filename, stack) → true when an uncaught error is the app's own: its file is in the app's folder
// (the page itself, its modules, its vendored React), or, with no file (a rejection), its stack names that folder. The
// FOLDER (".../Call-Schedule-App/"), never the origin: the Silvis app shares the origin (SEC 2136). A third-party script
// (OneSignal), an extension, a cross-origin "Script error." and a rejection with no frames (Safari's bare "Load failed",
// network noise) are not the app's, so a recurring one never overwrites a real crash's line.
function crashFromApp(folder, filename, stack) {
  const f = typeof folder === "string" ? folder : "";
  if (!/^https?:\/\/[^/]+\/(?:[^?#]*\/)?$/.test(f)) return false; // a folder URL, ending in "/"
  if (typeof filename === "string" && filename) return filename.indexOf(f) === 0;
  return typeof stack === "string" && stack.indexOf(f) >= 0;
}
