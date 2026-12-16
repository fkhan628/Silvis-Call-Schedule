// Silvis Call Schedule - Style Constants + theme tokens
// Ported from the Davenport app. appBadge (APPs) and backupBanner (Fierce
// backup weeks) were removed in Prompt 6 Slice A with the features they styled.
//
// Theme (Prompt 12 items O + R, Faraz 9/22; re-coloured 12/15): Illini Orange
// on Storm, the University of Illinois brand's own neutral - Faraz picked
// "Storm and Illini orange" from the 12/15 colour review (brand palette:
// brand.illinois.edu/visual-identity/color). THEME.light / THEME.dark name every
// colour the app uses; index-source.html reads them as
// T = THEME[dk ? "dark" : "light"] and the css object below is the light set (the
// dark sheet in index-source.html re-paints the light literals). Charcoal
// #242927, a deep Storm, is the structure (header bar, nav, primary buttons,
// card titles; its tokens keep their old name, navy); Illini Orange #FF5F05 is
// an ACCENT only (count badges, the active tab underline, the today ring),
// #C2410C wherever orange is text on white, #FFECE2 as its tint; OPEN stays red
// #B91C1C so it never competes with the accent. 12/15: every navy and blue-grey
// of the 9/22 theme (Illini Blue #13294B and its greys) moved to Storm's hue at
// about the same OKLab lightness (the dark card #242927 a step darker on
// purpose, so the dark OPEN red keeps 4.6:1 on it), so the ratios older
// comments quote for those values stay close (test/ui/contrast.mjs measures the
// live ones); the orange, the meaning colours (the East-vacation states among
// them, EASTVAC_SEG_TONES included), the surgeon colours and the painters' two
// highlight rows (PAINT_ROWS pending / draft) did not move. The opening screens (sign-in / sign-up / reset /
// set-password card, biometric "Welcome back", loading, crash) and their call
// to action are the orange OPENING gradient with white text - a step darker
// than the accent since 12/6, so the white meets 4.5:1 (see OPENING). The
// Davenport blue gradient the opening used before (hex 1a6fa8 -> 2488c8) and
// the green the manifest carried (hex 1f7a5c) are gone from the app; this
// comment is their only trace.
//
// Per-surgeon colours are DATA keyed by roster id (SURGEON_COLOR_BY_ID) and by
// roster type (OUTSIDE_SURGEON_COLOR for type "external", grey with a dashed
// border) - never by a surgeon's name in code. tx = text / pill foreground,
// bd = border, tg = pill tint (kept in both themes: a pill carries its own
// background), dk = the name written straight on the dark page. The grid,
// the roster pills rendered as buttons (css.badge(idx, entry)) and the exports
// (helpers.js exportColorsFor -> rosterColors(entry, idx)) all resolve through
// rosterColors; nothing in this file touches config.js's older code-keyed
// surgeonColors. Primary / backup stay text weight (P bold, B regular), never
// colour. The count badges (Alerts / Time off) write onAccent digits on the
// accent: the charcoal in light mode, the dark page in dark, both >= 4.5:1.

const font = "'Outfit', sans-serif";
const mono = "'JetBrains Mono', monospace";

const THEME = {
  light: {
    bg: "#F7F8F8", surface: "#FFFFFF", raised: "#F1F2F1", text: "#282A29", muted: "#676B6A", border: "#E1E3E2",
    inputBg: "#FFFFFF", inputBorder: "#D0D2D2",
    navy: "#242927", onNavy: "#FFFFFF", navyMuted: "#C2C6C5", navTab: "#E3E5E4", title: "#242927", badge: "#242927",
    primaryStart: "#242927", primaryEnd: "#363E3B", onPrimary: "#FFFFFF",
    // accentTint #FFECE2 (12/6, SEC 1410 #4: one shade lighter than #FFE8DB) - under the bold "newer" version chip's
    // accentText it read 4.39:1, now 4.52 (contrast.mjs holds that chip to WCAG's 4.5:1 text class since 12/6).
    accent: "#FF5F05", onAccent: "#242927", accentText: "#C2410C", accentTint: "#FFECE2",
    open: "#B91C1C", weekend: "#F1F2F1", holiday: "#FDF6DC", skeleton: "#E7E8E8",
    // The phone tab bar's Open shifts count (11/1 item 6): its digits on the OPEN red - light white 6.47:1; dark the page navy
    // 5.41:1 on #F06060 (white would read 3.21:1 there). contrast.mjs measures both; the wide nav's badge keeps #e04040 / #fff.
    onOpen: "#FFFFFF",
    // Success green as running text (Prompt 16 B2: "Saving", a sent test notification, the empty
    // open-shifts board's <span> - on a span, never a td: the dark sheet's td rule would repaint it)
    // - 4.99:1 on the card, 4.69:1 on the page; dark 6.17:1 / 7.38:1.
    success: "#1A8040",
    // Backup role word (My schedule / Following rows) and warning text (Setup issues, the generator's Warnings)
    // (HANDOFF 3.4 item 1, 9/27: the literal #7a5a20 read 2.29:1 on the dark card - the dark sheet never repainted it).
    // Light #7A5A20 = the backup role colour; dark #D4A84A = 6.57:1 card / 7.24:1 raised / 7.85:1 page.
    backupText: "#7A5A20", warnText: "#7A5A20",
    // Fairness bars (TotalsCard): the fill gradient against its track, both stops >= 3:1.
    barTrack: "#F0F1F0", barStart: "#242927", barEnd: "#363E3B",
    // Offer deadline notice (9/27, My schedule / Calendar): amber text on its own amber tint, the css.warnBox look in
    // light mode and a dark amber box in dark mode (the dark sheet repaints neither) - 5.64:1 light, 10.1:1 dark.
    noticeText: "#7A5A20", noticeBg: "#FBF1D8", noticeBorder: "#E8D090",
    // APP call days (Prompt 29): the grid's third line "A <name>" and the My APP days "You" cells - a muted rose no surgeon
    // pill uses, italic on the grid (no pill), so it reads apart from the P / B pills. Light appText 6.23:1 on the card, 5.54
    // on the weekend tint / raised box, 5.76 on the holiday tint, 5.86 on the page, 5.33 on appTint; dark 7.59 / 8.37 / 6.52 /
    // 9.08 / 7.55 (test/ui/contrast.mjs measures every pair).
    appText: "#86506A", appTint: "#F6EAF0",
    // The calendar's vacation bar (10/21): who is off that day, at the bottom of the day cell (Davenport's look). Light vacText
    // 7.93:1 on vacBar; dark 8.16 (test/ui/contrast.mjs measures both).
    vacBar: "#D8DAD9", vacText: "#393C3B",
    // Item 2 (Faraz 11/1): the ring around the signed-in surgeon's own P / B pills on the month grid - the pill's own 1 px border
    // (mineRim) and a box-shadow outside it (mineRing; 1 px in light, 1.5 px in dark). A pill keeps its light tint in both themes,
    // so light rings it in one ink and dark in a light ring with a dark rim between (a light ring alone melts into the tint, 1.0:1).
    // Never orange (the today outline, the over-soft badge) or violet (a Generate preview). The dark rim is written as a span's
    // border-color, so it must never be a light literal the dark <style> sheet repaints (its color-substring match would repaint the
    // pill's text) - data-layer [I2]. WCAG 1.4.11 (test/ui/contrast.mjs): light 14.48:1 on the card, 12.88 weekend, 13.37 holiday,
    // >= 12.32 on every pill tint; dark ring 12.22 / 13.48 / 10.50 and 14.62 on its rim, the rim >= 14.78 on every tint.
    mineRing: "#282A29", mineRim: "#282A29",
    // The painters' orange words (fix/painter-dark-mode, 10/3): "unsaved", "will clear", "will lift No primary", a one-role
    // reason ("backup only - ..."), the hint, the paste preview, the weekend day name, "range starts here", the unsaved count - in
    // the offer painter, the vacation painter and on My APP days (its unsaved mark). The light value is the literal the painters
    // always wrote (#a05010 - the light look is unchanged); T.accentText's #C2410C would read 4.29:1 on the range-start tint.
    // Light 5.75:1 on the card, 5.12 on the weekend tint, 5.13 on a drafted row, 4.77 on the range-start row, 5.40 / 5.00 on the
    // vacation painter's weekend / painted rows; dark (= accentText) 6.22 / 6.85 / 5.66 / 4.97 / 6.85 / 5.66 (contrast.mjs).
    paintText: "#A05010",
    // The offer painter's "OPEN" (P / B with no holder, today or later; 10.5 px / 800 on the day rows - the text class), 10/4.
    // Light = T.open (#B91C1C, the look is unchanged): 6.47:1 on a free row, 5.76 on the weekend tint, 5.41 on the range-start
    // row, 5.77 on a drafted row, 5.82 on the blocked row's tint. Dark #FF8A8A (the header's error red) - T.open's #F06060 read
    // 4.12:1 on a drafted row and 3.62:1 on the range-start row: 6.40 / 7.05 / 5.11 / 5.83 / 7.56 (contrast.mjs, unrounded >= 4.5).
    paintOpen: "#B91C1C",
  },
  dark: {
    bg: "#181C1A", surface: "#242927", raised: "#1E2322", text: "#EAECEB", muted: "#ACAFAE", border: "#3B4240",
    inputBg: "#1E2322", inputBorder: "#3B4240",
    navy: "#242927", onNavy: "#EAECEB", navyMuted: "#ACAFAE", navTab: "#D3D5D4", title: "#D3D5D4", badge: "#4B5552",
    primaryStart: "#363E3B", primaryEnd: "#4B5552", onPrimary: "#FFFFFF",
    accent: "#FF8A4C", onAccent: "#181C1A", accentText: "#FF8A4C", accentTint: "#3A2418",
    open: "#F06060", weekend: "#1E2322", holiday: "#3A3418", skeleton: "#303432",
    onOpen: "#181C1A",
    success: "#40C060",
    backupText: "#D4A84A", warnText: "#D4A84A",
    barTrack: "#1E2322", barStart: "#727F7A", barEnd: "#869490",
    noticeText: "#F2D08A", noticeBg: "#2E2612", noticeBorder: "#7A5A20",
    appText: "#DDAFC2", appTint: "#3A2232",
    vacBar: "#373C3B", vacText: "#D9DCDB",
    mineRing: "#EAECEB", mineRim: "#181C1A",
    paintText: "#FF8A4C",
    paintOpen: "#FF8A8A",
  },
};
const LIGHT = THEME.light;

// The painters' day-row tints (fix/painter-dark-mode, 10/3 - they were literals in index-source.html): a greyed (blocked)
// row, the range-start row, a drafted row (offer painter), and the vacation painter's painted / weekend rows (the offer
// painter's weekend row is T.weekend). A free row is T.surface. Every day row carries data-surface, so the dark sheet's
// active-navy rule never lifts a dark T.surface row to #2E5090. contrast.mjs measures the text tokens on each tint (the
// greyed row is a disabled control at 0.6 opacity - not measured, apart from T.paintOpen on its tint). The offer painter's
// "OPEN" is T.paintOpen since 10/4: T.open's dark red read 4.12 / 3.62:1 on the drafted / range-start rows. The light range-start
// row is #DEEDF8 (review 10/3: the literal #DCECF8 put T.muted at 4.495:1, which only a rounded comparison passed).
const PAINT_ROWS = {
  light: { blocked: "#F2F3F3", pending: "#DEEDF8", draft: "#EAF3FB", vacDraft: "#E6F2EA", vacWeekend: "#F7F8F8" },
  dark:  { blocked: "#191D1C", pending: "#1A3A5E", draft: "#1C3050", vacDraft: "#1C3050", vacWeekend: "#1E2322" },
};

// Opening screens (item R.3): orange gradient, white text, in both themes. The SSC tiles (15-18 px / 800) and the button
// labels (13-15 px / 700) are below WCAG's large size, so the 4.5:1 text class. Faraz 12/6 18:03 ("You can darken"): both
// stops a step darker in the same hue - start #FF5F05 -> #CC4C04 (white 3.05 -> 4.56:1), end #E8520A -> #C34508 (3.72 ->
// 5.03), the end kept a step darker so it still reads as a gradient. The accent (#FF5F05), the theme-color meta, the manifest
// and the supplied SSC icon files keep the brand orange (contrast.mjs measures both stops).
const OPENING = { start: "#CC4C04", end: "#C34508", text: "#FFFFFF", gradient: "linear-gradient(135deg,#CC4C04,#C34508)" };

// Item O.3 - keyed by roster id (s1..s6 are the ids in docs/silvis-seed.json).
// A pill name (11.5 px / 600) is normal text under WCAG, so every tx reads >= 4.5:1 on its own tint, the page, the card and
// the weekend and holiday cells (contrast.mjs's text class since 12/6). Faraz 12/6 14:52 ("5 yes to all"): Burchett's and
// Fierce's colours a step darker, the same hue (HSL hue and saturation kept, lightness lowered just far enough):
//   s2 #D9561A -> #B74916: 3.43:1 -> 4.56 on its tint, 3.53 -> 4.70 on the weekend cell, 3.96 -> 5.28 on white;
//   s5 #6B7F1A -> #687B19 (SEC 1410 #4, the near-miss on white) -> #637518: 4.21 -> 4.57 on the weekend cell, 4.23 -> 4.59 on its tint.
const SURGEON_COLOR_BY_ID = {
  s1: { tx: "#1F3A6B", bd: "#B7C6E2", tg: "#E8EEF8", dk: "#9DB8E8" }, // navy
  s2: { tx: "#B74916", bd: "#F2BFA4", tg: "#FDEBE1", dk: "#FF9A66" }, // orange (12/6: a step darker than #D9561A)
  s3: { tx: "#0F766E", bd: "#9FD6CF", tg: "#E3F4F1", dk: "#5ED3C6" }, // teal
  s4: { tx: "#6B3FA0", bd: "#CDB8E8", tg: "#F1EAF9", dk: "#C2A3EC" }, // plum
  s5: { tx: "#637518", bd: "#CCD69A", tg: "#F1F4E0", dk: "#C5D66A" }, // olive (12/6: two steps darker than #6B7F1A)
  s6: { tx: "#475569", bd: "#B9C2CF", tg: "#EDF0F4", dk: "#B6C2D3" }, // slate
};
// Roster type "external" (item M): grey, dashed border, in both themes. tx #6E6E6E (12/6, SEC 1410 #4: one shade darker than
// #737373, which read 4.31:1 on its tint - now 4.64; the dashed border keeps #737373, a graphic at 3:1).
const OUTSIDE_SURGEON_COLOR = { tx: "#6E6E6E", bd: "#737373", tg: "#F4F4F4", dk: "#A3A3A3", dashed: true };
// A roster id the table does not pin (a future hire) cycles these.
const FALLBACK_SURGEON_COLORS = [
  { tx: "#8A4B1F", bd: "#DDB48F", tg: "#F8ECE0", dk: "#E2A873" },
  { tx: "#3C4F9A", bd: "#B9C2EA", tg: "#EAEDFA", dk: "#AEB9F2" },
  { tx: "#4F6B2F", bd: "#BBD09F", tg: "#EEF5E5", dk: "#B9D690" },
];
// rosterColors(entry, idx) -> { tx, bd, tg, dk, dashed? } for a roster entry.
function rosterColors(entry, idx) {
  if (entry && entry.type === "external") return OUTSIDE_SURGEON_COLOR;
  if (entry && SURGEON_COLOR_BY_ID[entry.id]) return SURGEON_COLOR_BY_ID[entry.id];
  return FALLBACK_SURGEON_COLORS[(idx || 0) % FALLBACK_SURGEON_COLORS.length];
}
// A name written straight on the page: tx in light mode, dk in dark mode.
function rosterNameColor(c, dark) { const col = c || {}; return dark ? (col.dk || col.bd || THEME.dark.text) : (col.tx || THEME.light.text); }
// Pill border for a colour set (outside surgeons dashed).
function pillBorder(c) { const col = c || {}; return (col.dashed ? "1px dashed " : "1px solid ") + (col.bd || LIGHT.border); }

// iOS safe area (Prompt 16 A5). The viewport meta carries viewport-fit=cover and the status bar is black-translucent, so an
// installed PWA draws under the notch and the home indicator; these two env() readers (0px everywhere else) keep the UI out of
// them. Read them with a template literal AFTER the padding shorthand in the same style object (React applies keys in order).
const SAFE_AREA = { top: "env(safe-area-inset-top, 0px)", bottom: "env(safe-area-inset-bottom, 0px)" };
// The phone's bottom tab bar (11/1 item 6; index-source.html renders it instead of the header nav at <= 600 px): TABBAR_H px of
// tabs above the home indicator, padded below by the inset. TABBAR_CLEAR is its whole height - what a bottom-anchored sheet,
// banner or toast is lifted by while it shows, and the page's scroll padding (focus() / scrollIntoView stop above it). Kept here
// beside SAFE_AREA so index-source.html gains no env() literal and no new inset reader (data-layer A5 counts both).
const TABBAR_H = 56;
const TABBAR_CLEAR = `calc(${TABBAR_H}px + ${SAFE_AREA.bottom})`;

const css = {
  calInsets: { "--cal-left": "env(safe-area-inset-left, 0px)", "--cal-right": "env(safe-area-inset-right, 0px)" },
  publishInsets: { "--pub-top": SAFE_AREA.top, "--pub-bottom": SAFE_AREA.bottom },
  root: { fontFamily:font, background:LIGHT.bg, color:LIGHT.text, minHeight:"100vh" },
  hdr: { background:LIGHT.navy, borderBottom:`1px solid ${LIGHT.navy}`, padding:"14px 20px", paddingTop:`calc(${SAFE_AREA.top} + 14px)`, display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:10 },
  h1: { fontSize:21, fontWeight:700, color:LIGHT.onNavy, margin:0, letterSpacing:-0.5 },
  // A fixed bottom banner (update-available, minimum-version, session-expired): they stack 44 px apart, `stacked` = how many
  // show below this one. The lowest pads its bottom by the home-indicator inset; the ones above are lifted by it. Spread it
  // after the banner's padding shorthand. 11/1 item 6: `lift` = TABBAR_H while the phone tab bar shows - the lowest banner then
  // sits ON the bar (the bar pads the inset, the banner keeps its own 9 px) and the others stack 44 px apart above it; no lift =
  // the A5 placement exactly.
  bottomBanner: (stacked, lift) => lift ? { bottom: `calc(${(stacked || 0) * 44 + lift}px + ${SAFE_AREA.bottom})` } : stacked ? { bottom: `calc(${stacked * 44}px + ${SAFE_AREA.bottom})` } : { bottom: 0, paddingBottom: `calc(${SAFE_AREA.bottom} + 9px)` },
  // 11/1 item 6 - the phone tab bar: its layout (index-source.html paints it with theme tokens), the in-flow spacer that keeps
  // the page's last content above it, and `bottom` gap px above it (the toast 24; the More / Alerts sheets and backdrops 0).
  tabBar: { position:"fixed", left:0, right:0, bottom:0, zIndex:9100, display:"flex", alignItems:"stretch", height:TABBAR_CLEAR, paddingBottom:SAFE_AREA.bottom, boxSizing:"border-box" },
  tabBarSpacer: { height:TABBAR_CLEAR },
  aboveTabBar: (gap) => ({ bottom: `calc(${TABBAR_H + (gap || 0)}px + ${SAFE_AREA.bottom})` }),
  // ... and while a phone sheet (More, Alerts) stands on the bar a toast sits at the top instead, as over the painter sheets - it
  // never covers the sheet's rows (an Alerts give's Accept / Decline; review 11/1)
  topToast: { top: `calc(12px + ${SAFE_AREA.top})`, bottom: "auto" },
  sub: { fontSize:11, color:LIGHT.navyMuted, margin:"2px 0 0", letterSpacing:0.8, textTransform:"uppercase" },
  nav: { display:"flex", gap:3, flexWrap:"wrap" },
  // Nav tabs sit on the navy bar: the active tab is lifted a touch and underlined in the accent (the caller passes T.accent so dark mode gets its own).
  tab: (a, accent) => ({ background:a?"rgba(255,255,255,0.14)":"transparent", border:`1px solid ${a?"rgba(255,255,255,0.4)":"rgba(255,255,255,0.22)"}`, borderBottom:`2px solid ${a?(accent||LIGHT.accent):"transparent"}`, color:a?LIGHT.onNavy:LIGHT.navTab, borderRadius:7, padding:"5px 13px", fontSize:12, fontWeight:600, cursor:"pointer", fontFamily:font }),
  card: { background:LIGHT.surface, border:`1px solid ${LIGHT.border}`, borderRadius:10, padding:18, marginBottom:14, boxShadow:"0 1px 3px rgba(0,0,0,0.04)" },
  cardT: { fontSize:13, fontWeight:700, color:LIGHT.title, margin:"0 0 12px", textTransform:"uppercase", letterSpacing:1.2 },
  inp: { background:LIGHT.inputBg, border:`1px solid ${LIGHT.inputBorder}`, borderRadius:5, padding:"6px 10px", color:LIGHT.text, fontSize:13, fontFamily:font, outline:"none" },
  btn: a => ({ background:a?`linear-gradient(135deg,${LIGHT.primaryStart},${LIGHT.primaryEnd})`:LIGHT.raised, border:`1px solid ${a?LIGHT.navy:LIGHT.inputBorder}`, color:a?LIGHT.onPrimary:LIGHT.muted, borderRadius:7, padding:"7px 16px", fontSize:12, fontWeight:600, cursor:"pointer", fontFamily:font }),
  // The primary call to action (sign in / create account / reset / unlock; Accept & Publish): the orange gradient.
  cta: { background:OPENING.gradient, border:`1px solid ${OPENING.end}`, color:OPENING.text, borderRadius:7, padding:"7px 16px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:font },
  // Calendar tools card (Prompt 9 exports): one block per export family.
  toolBlock: { paddingBottom:12, marginBottom:12, borderBottom:`1px solid ${LIGHT.border}` },
  toolTitle: { fontSize:12, fontWeight:700, color:LIGHT.text, margin:"0 0 6px" },
  // Setup view (Prompt 6 Slice E): sub-section titles, compact controls, notice boxes.
  subT: { fontSize:12, fontWeight:700, color:LIGHT.text, margin:"12px 0 6px" },
  // A Setup checkbox label (index-source.html SuCheck, module scope with no dk): the light text token, which the dark
  // sheet repaints through its label[style*="color: rgb(31, 42, 58)"] rule (Prompt 16 B2 - #3a4a58 read 1.59:1 on the dark card).
  suCheck: { display:"inline-flex", alignItems:"center", gap:5, fontSize:12, color:LIGHT.text, marginRight:12, marginBottom:6, cursor:"pointer" },
  mini: (a) => ({ background:a?LIGHT.navy:"transparent", border:`1px solid ${a?LIGHT.navy:LIGHT.inputBorder}`, color:a?LIGHT.onNavy:LIGHT.muted, borderRadius:6, padding:"3px 9px", fontSize:11, fontWeight:600, cursor:"pointer", fontFamily:font }),
  danger: { background:"none", border:"1px solid #e8c0c0", color:"#904040", borderRadius:6, padding:"3px 9px", fontSize:11, fontWeight:600, cursor:"pointer", fontFamily:font },
  warnBox: { fontSize:12, color:"#7a5a20", background:"#fbf1d8", border:"1px solid #e8d090", borderRadius:6, padding:"8px 10px", lineHeight:1.5 },
  errBox: { fontSize:12, color:"#8a3030", background:"#fdeaea", border:"1px solid #e0a8a8", borderRadius:6, padding:"8px 10px", lineHeight:1.5 },
  okBox: { fontSize:12, color:"#1a6030", background:"#e8f8e8", border:"1px solid #a0d8a0", borderRadius:6, padding:"8px 10px", lineHeight:1.5 },
  tableWrap: { overflowX:"auto", border:`1px solid ${LIGHT.border}`, borderRadius:6 },
  // badge(idx, entry): a roster pill - colours by roster id / type (rosterColors), never by name.
  badge: (i, entry) => { const c = rosterColors(entry, i); return { display:"inline-flex", alignItems:"center", background:c.tg, color:c.tx, border:pillBorder(c), borderRadius:5, padding:"2px 9px", fontSize:12, fontWeight:600, whiteSpace:"nowrap", letterSpacing:0.3 }; },
  // brush(on, key, dark): an offer-painter brush chip (Prompt 14 part 3a). Armed = its GRADIENT with white text (the dark
  // sheet recolours flat buttons but exempts linear-gradient ones); idle = transparent with the brush's own text colour.
  // The outline (armed and idle) is the brush's border; in dark mode its dkBorder (fix/painter-dark-mode, 10/3: the light
  // outlines read 1.00 / 2.88 / 2.65 / 1.53:1 on the dark panel for primary / backup / either / no primary), and the armed
  // primary its dkGradient - the lifted navy the dark sheet would paint anyway, written here so that sheet's navy-gradient
  // rule (which forces border-color #2E5090, 1.84:1 on the panel) no longer reaches the chip and the dkBorder stays.
  brush: (on, key, dark) => { const b = OFFER_BRUSH[key] || OFFER_BRUSH.clear; return { minHeight:44, padding:"8px 14px", borderRadius:9, fontSize:13, fontWeight:800, fontFamily:font, cursor:"pointer", background:on ? (dark && b.dkGradient ? b.dkGradient : b.gradient) : "transparent", color:on ? "#FFFFFF" : b.text, border:`2px solid ${dark ? (b.dkBorder || b.border) : b.border}` }; },
};

// Offer painter brushes (Prompt 14 part 3a): primary = the navy, backup = an amber (the My-schedule backup gradient's
// family), either = a teal, noprimary = a purple (Prompt 28, 10/1: "No primary" - not on primary that day, backup is fine;
// white on #7A4BB0 about 6.1:1, #5B2E8C on #F1EAFA about 8:1), clear = grey. tint / text carry the drafted pill in both
// themes (a pill keeps its own background); gradient is the armed chip. Primary / backup stay distinguishable by word as
// well (P / B / P+B / NP). dkBorder = the chip's outline in dark mode, a light tone of the brush's own colour (10/3), each
// >= 3:1 on the dark panel #13294B (WCAG 1.4.11): primary 4.72, backup 6.57 (= THEME.dark.backupText), either 5.91, no primary
// 4.77, clear 4.09 (its light outline already passed); the light outlines on the white panel are 14.52 / 5.04 / 5.47 / 9.48 /
// 3.55 (contrast.mjs measures every one, idle and armed). dkGradient = the armed primary in dark mode (see css.brush).
// The armed chip's white label (13 px / 800, WCAG's 4.5:1 text class) on each stop of its gradient: Faraz 12/6 18:03 ("You can
// darken") - the three ends below it a step darker in the same hue, the starts, outlines, tints and pill text unchanged:
// backup #B08A30 -> #917127 (3.22 -> 4.57:1), either #149C90 -> #11847A (3.39 -> 4.56), clear #7A8A98 -> #677785 (3.55 -> 4.61).
const OFFER_BRUSH = {
  primary: { gradient: "linear-gradient(135deg,#242927,#363E3B)", border: "#242927", text: "#242927", tint: "#ECEEED", label: "Primary", short: "P", dkBorder: "#8C9693", dkGradient: "linear-gradient(135deg,#363E3B,#4B5552)" },
  backup:  { gradient: "linear-gradient(135deg,#8A6A20,#917127)", border: "#8A6A20", text: "#7A5A20", tint: "#FBF1D8", label: "Backup", short: "B", dkBorder: "#D4A84A" },
  either:  { gradient: "linear-gradient(135deg,#0F766E,#11847A)", border: "#0F766E", text: "#0F766E", tint: "#E3F4F1", label: "Either", short: "P+B", dkBorder: "#2EB8AA" },
  noprimary: { gradient: "linear-gradient(135deg,#5B2E8C,#7A4BB0)", border: "#5B2E8C", text: "#5B2E8C", tint: "#F1EAFA", label: "No primary", short: "NP", dkBorder: "#A982DB" },
  clear:   { gradient: "linear-gradient(135deg,#676B6A,#737574)", border: "#868887", text: "#676B6A", tint: "#F1F2F1", label: "Clear", short: "-", dkBorder: "#868887" },
};

// East-vacation marker (Prompt 15 part 3, 9/23): the person's Davenport vacation
// ranges under his review decision. A small DIAMOND (a rotated square), so it
// never passes for the round Silvis vacation dot beside it; keyed by the review
// STATE, never by a name: unreviewed = dashed amber outline (decide it - it is a
// Silvis vacation until then), away = solid outline in the person's own colour
// (a Silvis vacation), home = filled green (available at Silvis; no East call).
// The outlines clear 3:1 on the cell surface in both themes (data-layer pin);
// index-source.html passes textColorOf(id) for the person's colour.
const EASTVAC_COLORS = {
  light: { unreviewed: "#B45309", home: "#15803D", homeFill: "#86EFAC" },
  dark:  { unreviewed: "#FBBF24", home: "#4ADE80", homeFill: "#166534" },
};
function eastVacMarkStyle(state, dark, personColor) {
  const C = EASTVAC_COLORS[dark ? "dark" : "light"];
  const base = { display: "inline-block", width: 7, height: 7, borderRadius: 1, transform: "rotate(45deg)", flexShrink: 0, borderWidth: 1.5, boxSizing: "border-box" };
  if (state === "home") return Object.assign(base, { borderStyle: "solid", borderColor: C.home, background: C.homeFill });
  if (state === "away") return Object.assign(base, { borderStyle: "solid", borderColor: personColor || (dark ? THEME.dark.text : THEME.light.text), background: "transparent" });
  return Object.assign(base, { borderStyle: "dashed", borderColor: C.unreviewed, background: "transparent" });
}
// The three-way review control (unreviewed / away / home) as tappable segments;
// the active segment is filled in the state's tone with white text (every tone
// clears 4.5:1 under white), the others stay quiet. The fill is written as a
// flat linear-gradient on purpose: the dark sheet in index-source.html paints
// every plain button's text #C9D6E8 and a gradient button's text white, so the
// active segment keeps white-on-tone in both themes without a data-pill
// exception. 32px tall at least (phone tap target). The three tones are the
// states' own colours: the 12/15 Storm theme left them as they were (away keeps
// the 9/22 navy #13294B, dark #2E5090 - Astra's review of the Storm change).
const EASTVAC_SEG_TONES = {
  light: { unreviewed: "#B45309", away: "#13294B", home: "#15803D" },
  dark:  { unreviewed: "#92400E", away: "#2E5090", home: "#166534" },
};
function eastVacSegStyle(active, state, dark) {
  const T = THEME[dark ? "dark" : "light"];
  const tone = EASTVAC_SEG_TONES[dark ? "dark" : "light"][state] || EASTVAC_SEG_TONES.light.unreviewed;
  return {
    background: active ? "linear-gradient(135deg," + tone + "," + tone + ")" : "transparent", color: active ? "#FFFFFF" : T.muted, border: "1px solid " + (active ? tone : T.inputBorder),
    borderRadius: 6, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer", fontFamily: font, minHeight: 32, lineHeight: "22px", whiteSpace: "nowrap",
  };
}

// Node (tests: test/data-layer.test.js pins, test/ui/contrast.mjs).
if (typeof module !== "undefined" && module.exports) {
  module.exports = { THEME, OPENING, SURGEON_COLOR_BY_ID, OUTSIDE_SURGEON_COLOR, FALLBACK_SURGEON_COLORS, rosterColors, rosterNameColor, pillBorder, css, SAFE_AREA, TABBAR_H, TABBAR_CLEAR, EASTVAC_COLORS, EASTVAC_SEG_TONES, eastVacMarkStyle, eastVacSegStyle, OFFER_BRUSH, PAINT_ROWS };
}

/* ═══════════════════════════════════════════════════
   COMPONENT
   ═══════════════════════════════════════════════════ */
