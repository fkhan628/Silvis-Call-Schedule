// Silvis Call Schedule - theme contrast check (Prompt 12 item O.4's automated
// check, kept when item R superseded the rest of O.4).
//
// Loads the theme tokens from app-styles.js (THEME.light / THEME.dark, the
// per-surgeon table keyed by roster id, the outside-surgeon grey and the
// opening gradient) and measures every text / background pair the theme
// defines with the WCAG 2.x relative-luminance ratio. WCAG's own classes
// (12/6, SEC 1410 #4 - until then a "label" class let bold pill names and
// button labels pass at 3:1, which axe never did):
//   text    - every text below WCAG's large size, whatever its weight: running
//             text, links, the 11.5 px / 600 pill names, chips, badges, button
//             and tab labels: minimum 4.5:1 (WCAG 1.4.3)
//   large   - text of 24 px, or 18.66 px at 700+: minimum 3:1 (WCAG 1.4.3)
//   graphic - not text: the own-day ring and rim, the brush outlines, the today
//             ring, the active-tab underline, the fairness bar fills: minimum
//             3:1 (WCAG 1.4.11)
// KNOWN_BELOW lists the few rows below their WCAG minimum that are a look
// nobody has decided to change yet, each with its reason and the ratio it had
// when it was listed (its floor). Such a row prints KNOWN and passes while it
// holds its floor; it fails if it falls below the floor, and it fails if it
// starts to meet its minimum (the entry is stale: remove it). Every other row
// below its minimum fails. Every row says which class it is in. The smoke
// prints the table and fails on any failing row; `node test/ui/contrast.mjs`
// prints it alone (exit 1 on a failing row).
//
// Second table (Prompt 16 B2, 9/24): the REGIONS of index-source.html that
// test/ui/theme-regions.js names (notification settings, publish diff, snapshot
// list, SuCheck, open-shifts board, claim sheet; Setup > Rules since Prompt 24; the offer and vacation painter
// sheets since fix/painter-dark-mode, 10/3). Every literal hex text colour
// still written in one of them is measured against the region's surface in
// BOTH themes - in dark mode as the dark <style> sheet would repaint it (or not:
// an unmapped grey such as #3a4a58 stays and reads ~1.6:1 on the dark card).
// Body text needs 4.5:1; a literal at 24 px, or 18.66 px at 700+, counts as
// large text at 3:1. A region written entirely in T.* tokens contributes no
// rows - the token table above is its proof. This file is in package.json's
// test chain and a build.yml step, so both tables gate every deploy.
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..", "..");
const require = createRequire(import.meta.url);
const REG = require(path.join(__dirname, "theme-regions.js"));
export const REGIONS = REG.REGIONS;

export const hexToRgb = (hex) => {
  const h = String(hex || "").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error("not a 6-digit hex colour: " + hex);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const lum = (rgb) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
// contrastRatioExact - the unrounded WCAG ratio, which every pass / fail compares (review of fix/painter-dark-mode, 10/3:
// WCAG does not round - a 4.495:1 pair printed "4.50 ok" when the rounded value was compared). contrastRatio rounds to two
// decimals for display only.
export const contrastRatioExact = (fgHex, bgHex) => {
  const la = lum(hexToRgb(fgHex)), lb = lum(hexToRgb(bgHex));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
export const contrastRatio = (fgHex, bgHex) => Math.round(contrastRatioExact(fgHex, bgHex) * 100) / 100;

export const loadTheme = () => {
  const mod = require(path.join(ROOT, "app-styles.js"));
  if (!mod || !mod.THEME || !mod.THEME.light || !mod.THEME.dark) throw new Error("app-styles.js does not export THEME.light / THEME.dark");
  return mod;
};

// The classes and their minimums (see the head comment).
export const KLASS_MIN = { text: 4.5, large: 3, graphic: 3 };
// The rows below their WCAG minimum that are listed, not silent (see the head comment): "<theme> | <pair>" -> its floor
// (the unrounded ratio when listed, rounded DOWN to two decimals) and why it stands. Both groups go to Faraz as one question (SIL 12/6).
const BRUSH_WHY = "the offer painter's armed brush chip: a white 13 px / 800 label on its gradient (review 10/3 kept the look; WCAG's 4.5:1 text class since 12/6)";
const OPENING_WHY = "the brand orange OPENING gradient under white text: the SSC tiles (15-18 px / 800) and the sign-in buttons (13-15 px / 700) - below WCAG's large size, so the 4.5:1 text class; axe cannot measure text over a gradient";
export const KNOWN_BELOW = {
  "light | brush backup armed label on its gradient end": { floor: 3.21, why: BRUSH_WHY },
  "dark | brush backup armed label on its gradient end": { floor: 3.21, why: BRUSH_WHY },
  "light | brush either armed label on its gradient end": { floor: 3.39, why: BRUSH_WHY },
  "dark | brush either armed label on its gradient end": { floor: 3.39, why: BRUSH_WHY },
  "light | brush clear armed label on its gradient end": { floor: 3.54, why: BRUSH_WHY },
  "dark | brush clear armed label on its gradient end": { floor: 3.54, why: BRUSH_WHY },
  "opening | white SSC / button label on the orange gradient start": { floor: 3.04, why: OPENING_WHY },
  "opening | white SSC / button label on the orange gradient end": { floor: 3.72, why: OPENING_WHY },
};
// The pairs, each with its WCAG class.
export const contrastTable = (mod) => {
  const m = mod || loadTheme();
  const { THEME, SURGEON_COLOR_BY_ID, OUTSIDE_SURGEON_COLOR, OPENING } = m;
  const rows = [];
  const add = (theme, pair, fg, bg, klass) => {
    if (!(klass in KLASS_MIN)) throw new Error("contrast.mjs: '" + pair + "' has no WCAG class (" + klass + ") - text, large or graphic");
    rows.push({ theme, pair, fg, bg, klass, min: KLASS_MIN[klass], ratio: contrastRatio(fg, bg), exact: contrastRatioExact(fg, bg) });
  };
  for (const theme of ["light", "dark"]) {
    const T = THEME[theme];
    // running text
    add(theme, "body text on page", T.text, T.bg, "text");
    add(theme, "body text on card", T.text, T.surface, "text");
    add(theme, "muted text on page", T.muted, T.bg, "text");
    add(theme, "muted text on card", T.muted, T.surface, "text");
    add(theme, "body text in an input", T.text, T.inputBg, "text");
    // (9/27) also the day editor summary's "You" chip (orange text on the card, orange border) - held to the text class.
    // The summary's other colours are existing pairs: T.open / T.muted / T.text on the card.
    add(theme, "orange text (links, today's date) on card", T.accentText, T.surface, "text");
    add(theme, "orange text on page", T.accentText, T.bg, "text");
    // The bold (700) "newer" version chip: 11 px, so WCAG's text class (until 12/6 a "label" at 3:1 - it read 4.39:1, now 4.53
    // on the lighter #FFECE2 tint).
    add(theme, "orange text on its tint (bold chip)", T.accentText, T.accentTint, "text");
    add(theme, "OPEN red on card", T.open, T.surface, "text");
    add(theme, "OPEN red on page", T.open, T.bg, "text");
    // Prompt 24 (10/1): the raised box (Setup > Rules - the summary in plain words, the pattern rows, the group rules box).
    add(theme, "body text on the raised box", T.text, T.raised, "text");
    add(theme, "muted text on the raised box", T.muted, T.raised, "text");
    add(theme, "orange text on the raised box", T.accentText, T.raised, "text");
    add(theme, "OPEN red on the raised box", T.open, T.raised, "text");
    // Prompt 16 B2: the success green (Saving / "No open shifts" / a sent test notification) is a token too.
    if (T.success) { add(theme, "success green on card", T.success, T.surface, "text"); add(theme, "success green on page", T.success, T.bg, "text"); }
    // HANDOFF 3.4 item 1 (9/27): the Backup role word on My schedule / Following rows, and the warning text
    // (Setup issues, the generator's Warnings) - the literal #7a5a20 read 2.29:1 on the dark card.
    add(theme, "backup role word on card", T.backupText, T.surface, "text");
    add(theme, "backup role word on page", T.backupText, T.bg, "text");
    add(theme, "warning text on card", T.warnText, T.surface, "text");
    // 9/27: the offer deadline notice (My schedule / Calendar) - running text on its own amber box, both themes.
    if (T.noticeText) add(theme, "offer deadline notice text on its box", T.noticeText, T.noticeBg, "text");
    add(theme, "header title on the navy bar", T.onNavy, T.navy, "text");
    add(theme, "header subline on the navy bar", T.navyMuted, T.navy, "text");
    add(theme, "nav tab label (inactive) on the navy bar", T.navTab, T.navy, "text");
    add(theme, "card title (navy) on card", T.title, T.surface, "text");
    // Prompt 29: the APP line (the grid's third line "A <name>", italic 600 at 10.5 / 9 px - held to the text class) on every
    // cell surface and the page, and the My APP days "You" text on its own tint.
    add(theme, "APP line on card", T.appText, T.surface, "text");
    add(theme, "APP line on the weekend tint", T.appText, T.weekend, "text");
    add(theme, "APP line on the holiday tint", T.appText, T.holiday, "text");
    add(theme, "APP line on page", T.appText, T.bg, "text");
    add(theme, "APP text on its tint (My APP days)", T.appText, T.appTint, "text");
    // 10/21: the calendar's vacation bar - its names (600 at 9.5 / 8.5 px, held to the text class) on the bar's own grey
    add(theme, "vacation bar names on the bar", T.vacText, T.vacBar, "text");
    // Item 2 (Faraz 11/1): the ring around the signed-in surgeon's own grid pills - a graphic (WCAG 1.4.11), 3:1:
    // the ring on every cell surface it can sit on, the rim (the pill's own border) on every pill tint, and in dark mode the light
    // ring against its dark rim (light mode draws both in one ink)
    add(theme, "own-day ring on card", T.mineRing, T.surface, "graphic");
    add(theme, "own-day ring on the weekend tint", T.mineRing, T.weekend, "graphic");
    add(theme, "own-day ring on the holiday tint", T.mineRing, T.holiday, "graphic");
    if (T.mineRing !== T.mineRim) add(theme, "own-day ring against its rim", T.mineRing, T.mineRim, "graphic");
    for (const id of Object.keys(SURGEON_COLOR_BY_ID)) add(theme, `own-day rim on pill ${id}'s tint`, T.mineRim, SURGEON_COLOR_BY_ID[id].tg, "graphic");
    add(theme, "own-day rim on the outside surgeon tint", T.mineRim, OUTSIDE_SURGEON_COLOR.tg, "graphic");
    (m.FALLBACK_SURGEON_COLORS || []).forEach((c, i) => add(theme, `own-day rim on fallback pill ${i}'s tint`, T.mineRim, c.tg, "graphic"));
    // fix/painter-dark-mode (10/3): the painters' orange words (T.paintText: unsaved, will clear, the hint, a one-role reason,
    // the weekend day name, "range starts here") and My APP days' unsaved mark "*", on the card / a free row and the weekend
    // tint; then the day rows' text on every painter row tint (app-styles.js PAINT_ROWS - the greyed row is a disabled control
    // at 0.6 opacity, not measured).
    add(theme, "painter orange words / APP unsaved mark on card", T.paintText, T.surface, "text");
    add(theme, "painter orange words on the weekend tint", T.paintText, T.weekend, "text");
    const PR = (m.PAINT_ROWS || {})[theme] || {};
    for (const k of ["pending", "draft", "vacDraft", "vacWeekend"]) {
      if (!PR[k]) continue;
      add(theme, `painter orange words on the ${k} row`, T.paintText, PR[k], "text");
      add(theme, `painter day text on the ${k} row`, T.text, PR[k], "text");
      add(theme, `painter muted text on the ${k} row`, T.muted, PR[k], "text");
    }
    // 10/4: the offer painter's "OPEN" (T.paintOpen, 10.5 px / 800 - the text class) on every day-row background it can sit on:
    // a free row (T.surface), the weekend tint (T.weekend), the range-start and drafted rows, and the blocked row's tint (that
    // row is a disabled control at 0.6 opacity, as for every text on it). T.open's dark #F06060 read 4.12:1 on the drafted and
    // 3.62:1 on the range-start row. The vacation painter shows no OPEN (its only T.open is "cancel start", on the panel).
    add(theme, "painter OPEN red on a free row (card)", T.paintOpen, T.surface, "text");
    add(theme, "painter OPEN red on the weekend tint", T.paintOpen, T.weekend, "text");
    for (const k of ["pending", "draft", "blocked"]) add(theme, `painter OPEN red on the ${k} row${k === "blocked" ? " (its tint)" : ""}`, T.paintOpen, PR[k], "text");
    // The brushes (WCAG 1.4.11): each chip's outline - idle and armed alike - against the header panel (dark mode: dkBorder),
    // the armed chip's white label on both stops of its gradient (dark primary: dkGradient), and the drafted pill's text on its
    // own tint (a pill keeps its tint in both themes - data-pill keeps the dark sheet off the Primary pill's navy text).
    // The armed labels are 13 px / 800 - WCAG's text class: the backup (3.22), either (3.39) and clear (3.55) gradient ends are
    // below it, listed in KNOWN_BELOW (review 10/3 kept the look, which predates fix/painter-dark-mode - a question for Faraz).
    for (const [k, b] of Object.entries(m.OFFER_BRUSH || {})) {
      add(theme, `brush ${k} outline on the panel (idle+armed)`, theme === "dark" ? (b.dkBorder || b.border) : b.border, T.surface, "graphic");
      const grad = theme === "dark" && b.dkGradient ? b.dkGradient : b.gradient;
      (String(grad).match(/#[0-9A-Fa-f]{6}/g) || []).forEach((stop, i) => add(theme, `brush ${k} armed label on its gradient ${i ? "end" : "start"}`, "#FFFFFF", stop, "text"));
      add(theme, `painter pill ${k} text on its tint`, b.text, b.tint, "text");
    }
    // bold labels (below WCAG's large size: the text class) and graphics
    add(theme, "primary button label", T.onPrimary, T.primaryEnd, "text");
    add(theme, "primary button label (gradient start)", T.onPrimary, T.primaryStart, "text");
    add(theme, "mini / tab active label on navy", T.onNavy, T.navy, "text");
    add(theme, "today ring (orange glyph) on card", T.accent, T.surface, "graphic");
    add(theme, "active-tab underline (orange) on the navy bar", T.accent, T.navy, "graphic");
    // Item E2 (9/25): the month grid's E badge and its legend swatch were T.badge's only readers and came off
    // the grid; nothing in the app renders T.badge any more (My schedule's E badge writes its own #5a3a90 on #e8e0f8).
    // The row and the token (app-styles.js THEME.light / THEME.dark .badge) stay until a later cleanup pass that drops
    // both together - E2 touched no theme file; the row name is kept so the printed table reads as before.
    add(theme, "E badge (white on navy glyph)", "#FFFFFF", T.badge, "text");
    // 9px 700 digits are read as text (review of TH): light uses navy digits on the orange, dark the page navy.
    add(theme, "count badge digits on the accent", T.onAccent, T.accent, "text");
    // 11/1 item 6: the phone tab bar's Open shifts count - its digits on the OPEN red (light white, dark the page navy)
    add(theme, "open-slot count digits on the OPEN red (phone tab bar)", T.onOpen, T.open, "text"); // 6.47 / 5.41
    // Fairness bars: the gradient fill (start and end) against its track.
    add(theme, "fairness bar fill (start) on its track", T.barStart, T.barTrack, "graphic");
    add(theme, "fairness bar fill (end) on its track", T.barEnd, T.barTrack, "graphic");
    for (const id of Object.keys(SURGEON_COLOR_BY_ID)) {
      const c = SURGEON_COLOR_BY_ID[id];
      // a pill name is 11.5 px / 600 - WCAG's text class (until 12/6 a "label" at 3:1: Burchett's read 3.43:1, Fierce's 4.21)
      add(theme, `pill ${id} name on its tint`, c.tx, c.tg, "text");
      add(theme, `name ${id} on page`, theme === "dark" ? c.dk : c.tx, T.bg, "text");
      add(theme, `name ${id} on card`, theme === "dark" ? c.dk : c.tx, T.surface, "text");
      // Faraz 11/12 (held initials): the hollow dotted pill writes the name straight on the calendar cell - the card is the
      // row above, the weekend and holiday tints are these (a name at 600: the text class; its dotted border is the same ink)
      add(theme, `held pill ${id} name on the weekend tint`, theme === "dark" ? c.dk : c.tx, T.weekend, "text");
      add(theme, `held pill ${id} name on the holiday tint`, theme === "dark" ? c.dk : c.tx, T.holiday, "text");
    }
    add(theme, "outside surgeon pill on its tint", OUTSIDE_SURGEON_COLOR.tx, OUTSIDE_SURGEON_COLOR.tg, "text");
    (m.FALLBACK_SURGEON_COLORS || []).forEach((c, i) => add(theme, `fallback pill ${i} name on its tint`, c.tx, c.tg, "text"));
    add(theme, "outside surgeon name on page", theme === "dark" ? OUTSIDE_SURGEON_COLOR.dk : OUTSIDE_SURGEON_COLOR.tx, T.bg, "text");
  }
  // The generator preview box (gen-preview, #faf7ff) is not repainted by the dark sheet: its Warnings read LIGHT.warnText in both themes.
  add("both", "warning text on the generator preview box #FAF7FF", THEME.light.warnText, "#FAF7FF", "text");
  // opening screens (theme-independent orange gradient, white text: the SSC at 15-18 px / 800 and the buttons at 13-15 px / 700 -
  // below WCAG's large size, so the text class; both rows are in KNOWN_BELOW)
  add("opening", "white SSC / button label on the orange gradient start", OPENING.text, OPENING.start, "text");
  add("opening", "white SSC / button label on the orange gradient end", OPENING.text, OPENING.end, "text");
  for (const r of rows) r.ok = r.exact >= r.min;
  // KNOWN_BELOW: a listed row passes while it holds its floor; one that meets its minimum now is a stale entry, and an entry
  // that names no row is stale too - both fail, so the list never outlives the look it excuses.
  const named = new Set();
  for (const r of rows) {
    const k = KNOWN_BELOW[r.theme + " | " + r.pair];
    if (!k) continue;
    named.add(r.theme + " | " + r.pair);
    r.known = k.why; r.floor = k.floor;
    if (r.ok) { r.ok = false; r.stale = true; } else r.ok = r.exact >= k.floor;
  }
  for (const key of Object.keys(KNOWN_BELOW)) if (!named.has(key)) rows.push({ theme: key.split(" | ")[0], pair: key.split(" | ")[1] + " (KNOWN_BELOW names no such row)", fg: "-", bg: "-", klass: "-", min: 0, ratio: 0, exact: 0, ok: false, stale: true, known: KNOWN_BELOW[key].why });
  return rows;
};

export const formatTable = (rows) => {
  const w = (s, n) => String(s).padEnd(n);
  const lines = [w("theme", 8) + w("pair", 50) + w("fg", 9) + w("bg", 9) + w("ratio", 8) + w("min", 5) + w("class", 8) + "ok"];
  const verdict = (r) => !r.known ? (r.ok ? "ok" : "FAIL") : r.stale ? "FAIL - a stale KNOWN_BELOW entry (it meets its minimum, or names no row): remove it" : r.ok ? "KNOWN (floor " + r.floor + ")" : "FAIL - below its KNOWN floor " + r.floor;
  for (const r of rows) lines.push(w(r.theme, 8) + w(r.pair, 50) + w(r.fg, 9) + w(r.bg, 9) + w(r.ratio.toFixed(2), 8) + w(r.min, 5) + w(r.klass, 8) + verdict(r));
  return lines.join("\n");
};

// Prompt 16 B2 - the regions: one row per literal text colour per theme. `src` defaults to the
// working tree's index-source.html (a caller may pass another revision's text).
export const regionTable = (src) => {
  const text = src !== undefined ? String(src) : fs.readFileSync(path.join(ROOT, "index-source.html"), "utf8");
  const rows = [];
  for (const region of REG.REGIONS) {
    const { text: slice, firstLine } = REG.extractRegion(text, region);
    for (const hit of REG.scanRegion(slice, firstLine)) {
      const klass = REG.isLarge(hit) ? "large" : "text";
      for (const theme of ["light", "dark"]) {
        const fg = theme === "dark" ? REG.darkPaintOf(hit) : hit.light;
        const bg = hit.ownBg ? hit.ownBg[theme] : region.surface[theme];
        const ratio = contrastRatio(fg, bg);
        const min = klass === "text" ? 4.5 : 3;
        rows.push({ region: region.key, theme, line: hit.line, tag: hit.tag, literal: hit.light, fg, bg, ratio, min, klass, ok: contrastRatioExact(fg, bg) >= min });
      }
    }
  }
  return rows;
};

export const formatRegionTable = (rows) => {
  const w = (s, n) => String(s).padEnd(n);
  const lines = [w("region", 18) + w("theme", 7) + w("line", 6) + w("tag", 7) + w("literal", 9) + w("paints", 9) + w("bg", 9) + w("ratio", 7) + w("min", 5) + w("class", 7) + "ok"];
  for (const r of rows) lines.push(w(r.region, 18) + w(r.theme, 7) + w(r.line, 6) + w(r.tag, 7) + w(r.literal, 9) + w(r.fg, 9) + w(r.bg, 9) + w(r.ratio.toFixed(2), 7) + w(r.min, 5) + w(r.klass, 7) + (r.ok ? "ok" : "FAIL"));
  return lines.join("\n");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rows = contrastTable();
  console.log(formatTable(rows));
  const bad = rows.filter(r => !r.ok), known = rows.filter(r => r.known && r.ok);
  console.log(bad.length ? `\n${bad.length} pair(s) failing (below their minimum, below a KNOWN floor, or a stale KNOWN entry)` : `\nall ${rows.length} pairs pass: ${rows.length - known.length} meet their WCAG minimum (text 4.5:1, large and graphic 3:1), ${known.length} KNOWN below it`);
  if (known.length) console.log("KNOWN below their WCAG minimum (KNOWN_BELOW - a look not yet decided):\n" + Array.from(new Set(known.map(r => r.known))).map(why => "  - " + why + ": " + known.filter(r => r.known === why).map(r => r.theme + " " + r.pair.replace(/ on (its|the orange) gradient/, "") + " " + r.ratio.toFixed(2)).join(", ")).join("\n"));
  const reg = regionTable();
  console.log("\nregions (Prompt 16 B2 + Setup > Rules) - literal text colours still written in index-source.html:");
  console.log(reg.length ? formatRegionTable(reg) : "  none - every text colour in the regions is a theme token");
  const regBad = reg.filter(r => !r.ok);
  if (regBad.length) {
    const worst = regBad.slice().sort((a, b) => a.ratio - b.ratio)[0];
    console.log(`\n${regBad.length} region row(s) below their minimum; worst: ${worst.region} ${worst.theme} line ${worst.line} <${worst.tag}> ${worst.literal} paints ${worst.fg} on ${worst.bg} = ${worst.ratio}:1 (min ${worst.min})`);
  } else console.log(`\nregion rows: ${reg.length}, none below their minimum`);
  process.exit(bad.length || regBad.length ? 1 : 0);
}
