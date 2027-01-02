// AppDrawer 0.9 — swipe up on the home screen opens a full screen app list (Android style).
// The home screen itself is unchanged. Actions go through target-action with the setTitle: trick.

let ctrl = null;            // one UIViewController, used only as the target of buttons and recognizers
let swipeUp = null;         // opens the drawer
let swipeDown = null;       // closes the drawer
let panel = null;           // root view of the open drawer
let apps = [];              // [{ id, name }]
let open = false;
let gesturesDone = false;
let switchedOn = true;
let lastNote = "";
let scrollView = null;
let dragPan = null;
let scrollPan = null;
let scrollStart = 0;
let maxOffset = 0;
let flingV = 0;
let flingTimer = null;
let openTimer = null;
let openT0 = 0;
let openFrom = 70;
let openDur = 0.34;
let watchTimer = null;
let dockHint = null;
let win = null;
let panelTop = 54;          // what went wrong the last time, shown in the drawer

function logErr(what, e) { try { log("AppDrawer: " + what + ": " + e); } catch (x) {} }
function safe(fn, dflt) { try { const v = fn(); return v === undefined ? dflt : v; } catch (e) { return dflt; } }

// ---------- the app list: the same API jinsb's own Apps tab uses ----------

function appCount(arr) {
  if (!arr) return 0;
  if (Array.isArray(arr)) return arr.length;
  const c = safe(() => arr.count(), null);
  if (c !== null) return Number(c);
  const l = safe(() => arr.length(), null);
  return l === null ? 0 : Number(l);
}

function appAt(arr, i) {
  if (Array.isArray(arr)) return arr[i];
  return safe(() => arr.objectAtIndex_(i), null);
}

function loadApps() {
  const out = [];
  try {
    const ws = cls("LSApplicationWorkspace");
    if (!ws) { lastNote = "no LSApplicationWorkspace"; log("AppDrawer: " + lastNote); return out; }
    const w = safe(() => ws.defaultWorkspace(), null);
    if (!w) { lastNote = "no defaultWorkspace"; log("AppDrawer: " + lastNote); return out; }
    const all = safe(() => w.allInstalledApplications(), null);
    if (!all) { lastNote = "allInstalledApplications is nil"; log("AppDrawer: " + lastNote); return out; }
    const n = appCount(all);
    log("AppDrawer: installed " + n);
    for (let i = 0; i < n; i++) {
      try {
        const a = appAt(all, i);
        if (!a) continue;
        const type = safe(() => a.applicationType(), "");
        if (type && String(type) !== "User") continue;
        let id = safe(() => a.applicationIdentifier(), null);
        if (!id) id = safe(() => a.bundleIdentifier(), null);
        if (!id || typeof id !== "string") continue;
        let name = safe(() => a.localizedName(), null);
        if (!name || typeof name !== "string") name = id;
        out.push({ id: id, name: name });
      } catch (e) { logErr("app " + i, e); }
    }
    out.sort((x, y) => { try { return String(x.name).localeCompare(String(y.name)); } catch (e) { return 0; } });
    log("AppDrawer: apps " + out.length);
    if (!out.length) lastNote = "0 of " + n + " installed apps";
  } catch (e) { lastNote = String(e); logErr("loadApps", e); }
  return out;
}

function iconFor(bid) {
  // the same method jinsb's Apps tab uses to draw an app icon
  const img = safe(() => cls("UIImage")._applicationIconImageForBundleIdentifier_format_(bid, 2), null);
  return img || null;
}

function openApp(index) {
  const app = apps[index];
  if (!app) return;
  log("AppDrawer: open " + app.name + " (" + app.id + ")");
  closeDrawer();
  try {
    cls("UIApplication").sharedApplication().launchApplicationWithIdentifier_suspended_(app.id, false);
  } catch (e) {
    logErr("launch, trying workspace", e);
    try { cls("LSApplicationWorkspace").defaultWorkspace().openApplicationWithBundleID_(app.id); }
    catch (e2) { logErr("openApplication", e2); }
  }
}

// ---------- the drawer view ----------

function columns() {
  let c = 4;
  try { c = Math.round(Number(pref("columns"))); } catch (e) { c = 4; }
  if (!(c >= 3 && c <= 6)) c = 4;
  return c;
}

function iconSize() { let s = 56; try { s = Math.round(Number(pref("iconSize"))); } catch (e) { s = 56; } if (!(s >= 32 && s <= 84)) s = 56; return s; }

function makeButton(x, y, w, h, tag) {
  const b = cls("UIButton").buttonWithType_(0);
  b.setFrame_([x, y, w, h]);
  b.setTag_(tag);
  b.setBackgroundColor_(cls("UIColor").clearColor());
  b.addTarget_action_forControlEvents_(ctrl, "setTitle:", 1 << 6);
  return b;
}

function buildDrawer() {
  const W = device.width, H = device.height;
  const cols = columns();
  apps = loadApps();

  const root = cls("UIView").alloc().init();
  root.setFrame_([0, panelTop, W, H - panelTop]);
  root.setBackgroundColor_(cls("UIColor").clearColor());
  try {
    let eff = null;
    const gc = cls("UIGlassEffect");
    if (gc) { try { eff = gc.alloc().init(); } catch (e1) { eff = null; } }
    if (!eff) { try { eff = cls("UIBlurEffect").effectWithStyle_(11); } catch (e2) { eff = null; } }
    log("AppDrawer: effect " + (eff ? "yes" : "none"));
    if (eff) { const bv = cls("UIVisualEffectView").alloc().initWithEffect_(eff); bv.setFrame_([0, 0, W, H - panelTop]); root.addSubview_(bv); }
  } catch (e) { logErr("glass", e); }
  try {
    root.setClipsToBounds_(true);
    const lay = root.layer();
    let rr = 55;
    try { rr = Number(cls("UIScreen").mainScreen()._displayCornerRadius()) || 55; } catch (e1) { rr = 55; }
    lay.setCornerRadius_(rr);
    lay.setCornerCurve_("continuous");
    lay.setBorderWidth_(1);
    lay.setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.25).CGColor());
  } catch (e) { logErr("corners", e); }

  const sv = cls("UIScrollView").alloc().init();
  scrollView = sv;
  sv.setFrame_([0, 52, W, H - panelTop - 52]);
  sv.setBackgroundColor_(cls("UIColor").clearColor());
  sv.setShowsVerticalScrollIndicator_(true);
  sv.setAlwaysBounceVertical_(true);
  try {
    const hd = cls("UIView").alloc().init();
    hd.setFrame_([0, 0, W, 52]);
    hd.setBackgroundColor_(cls("UIColor").clearColor());
    const grab = cls("UIView").alloc().init();
    grab.setFrame_([W / 2 - 20, 10, 40, 5]);
    grab.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.35));
    grab.setClipsToBounds_(true);
    try { grab.layer().setCornerRadius_(2.5); } catch (e0) {}
    hd.addSubview_(grab);
    root.addSubview_(hd);
    dragPan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(ctrl, "setTitle:");
    hd.addGestureRecognizer_(dragPan);
  } catch (e) { logErr("header", e); }

  const pad = 8, topPad = 34;
  const iconPx = iconSize();
  const cellH = iconPx + 40;
  const cellW = (W - pad * 2) / cols;
  const rows = Math.max(1, Math.ceil(apps.length / cols));
  const contentH = Math.max(H - panelTop, topPad + rows * cellH + 20);
  sv.setContentSize_([0, 0, W, contentH]);
  maxOffset = Math.max(0, contentH - (H - panelTop - 52));
  try {
    sv.setDelaysContentTouches_(false);
    sv.setCanCancelContentTouches_(false);
    try { sv.panGestureRecognizer().setEnabled_(false); } catch (e0) {}
    scrollPan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(ctrl, "setTitle:");
    sv.addGestureRecognizer_(scrollPan);
    log("AppDrawer: scroll pan added");
  } catch (e) { logErr("scroll pan", e); }

  // a tap on the dimmed background closes the drawer (tag -1)
  try {
    const bg = cls("UIButton").buttonWithType_(0);
    bg.setFrame_([0, 0, W, contentH]);
    bg.setTag_(-1);
    bg.addTarget_action_forControlEvents_(ctrl, "setTitle:", 1 << 6);
    sv.addSubview_(bg);
  } catch (e) { logErr("background", e); }

  // heading
  try {
    const h = cls("UILabel").alloc().init();
    h.setFrame_([pad, 8, W - pad * 2, 22]);
    h.setText_("Приложения · " + apps.length);
    h.setFont_(cls("UIFont").boldSystemFontOfSize_(13));
    h.setTextColor_(cls("UIColor").whiteColor());
    h.setTextAlignment_(1);
    h.setBackgroundColor_(cls("UIColor").clearColor());
    sv.addSubview_(h);
  } catch (e) { logErr("heading", e); }


  const white = cls("UIColor").whiteColor();
  const font = cls("UIFont").systemFontOfSize_(11);

  for (let i = 0; i < apps.length; i++) {
    try {
      const app = apps[i];
      const row = Math.floor(i / cols), col = i % cols;
      const x = pad + col * cellW, y = topPad + row * cellH;

      const img = iconFor(app.id);
      if (img) {
        const iv = cls("UIImageView").alloc().init();
        iv.setFrame_([x + (cellW - iconPx) / 2, y + 6, iconPx, iconPx]);
        iv.setImage_(img);
        iv.setContentMode_(2);
        sv.addSubview_(iv);
      } else {
        // a letter tile when there is no icon
        const tile = cls("UILabel").alloc().init();
        tile.setFrame_([x + (cellW - iconPx) / 2, y + 6, iconPx, iconPx]);
        tile.setText_(String(app.name).slice(0, 1).toUpperCase());
        tile.setFont_(cls("UIFont").boldSystemFontOfSize_(Math.round(iconPx * 0.46)));
        tile.setTextColor_(white);
        tile.setTextAlignment_(1);
        tile.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.18));
        tile.setClipsToBounds_(true);
        sv.addSubview_(tile);
      }

      const lbl = cls("UILabel").alloc().init();
      lbl.setFrame_([x + 2, y + iconPx + 8, cellW - 4, 27]);
      lbl.setText_(app.name);
      lbl.setFont_(font);
      lbl.setTextColor_(white);
      lbl.setTextAlignment_(1);
      lbl.setNumberOfLines_(2);
      lbl.setBackgroundColor_(cls("UIColor").clearColor());
      sv.addSubview_(lbl);

      sv.addSubview_(makeButton(x, y, cellW, cellH, i));
    } catch (e) { logErr("cell " + i, e); }
  }

  // if nothing came through, say so in the middle of the screen
  if (!apps.length) {
    try {
      const m = cls("UILabel").alloc().init();
      m.setFrame_([16, H / 2 - 30, W - 32, 60]);
      m.setText_("Список приложений пуст: " + (lastNote || "неизвестная ошибка"));
      m.setFont_(cls("UIFont").systemFontOfSize_(15));
      m.setTextColor_(white);
      m.setTextAlignment_(1);
      m.setNumberOfLines_(4);
      m.setBackgroundColor_(cls("UIColor").clearColor());
      sv.addSubview_(m);
    } catch (e) { logErr("note", e); }
  }

  root.addSubview_(sv);
  log("AppDrawer: built " + apps.length + " cells in " + rows + " rows");
  return root;
}

function hostView() {
  const a = safe(() => views("SBHomeScreenWindow"), null);
  if (a && a.length) return a[0];
  const b = safe(() => views("UIWindow"), null);
  if (b && b.length) return b[0];
  return null;
}

function openDrawer() {
  if (open) return;
  try {
    if (!switchedOn) return;
    const host = hostView();
    if (!host) { log("AppDrawer: no host window"); return; }
    panelTop = 54;
    try {
      const sa = host.safeAreaInsets();
      if (sa) { const v = (sa.top !== undefined) ? sa.top : sa[0]; if (v !== undefined && Number(v) > 20) panelTop = Number(v); }
    } catch (e0) { logErr("safearea", e0); }
    log("AppDrawer: top " + panelTop);
    panel = buildDrawer();
    try {
      const scene = host.windowScene();
      if (scene) win = cls("UIWindow").alloc().initWithWindowScene_(scene);
      else win = cls("UIWindow").alloc().initWithFrame_([0, 0, device.width, device.height]);
      win.setFrame_([0, 0, device.width, device.height]);
      win.setWindowLevel_(100);
      win.setBackgroundColor_(cls("UIColor").clearColor());
      win.setHidden_(false);
      win.addSubview_(panel);
      log("AppDrawer: own window");
    } catch (e1) { logErr("own window", e1); win = null; host.addSubview_(panel); }
    open = true;
    startOpenAnim();
    startWatch();
    if (swipeUp) swipeUp.setEnabled_(false);
    if (swipeDown) swipeDown.setEnabled_(false);
    log("AppDrawer: opened");
  } catch (e) {
    logErr("openDrawer", e);
    try { if (panel) panel.removeFromSuperview(); } catch (x) {}
    panel = null; open = false; scrollView = null;
  }
}

function closeDrawer() {
  if (!open && !panel) return;
  try { if (panel) { panel.setHidden_(true); panel.removeFromSuperview(); } } catch (e) { logErr("close", e); }
  try { if (win) { win.setHidden_(true); win = null; } } catch (e) { logErr("win close", e); }
  stopFling();
  stopOpenAnim();
  stopWatch();
  panel = null; open = false; scrollView = null;
  if (switchedOn) { if (swipeUp) swipeUp.setEnabled_(true); if (swipeDown) swipeDown.setEnabled_(true); }
  log("AppDrawer: closed");
}

function toggle() { if (open) closeDrawer(); else openDrawer(); }

// ---------- gestures on the home screen ----------

function setupGestures() {
  if (gesturesDone) return;
  try {
    const host = hostView();
    if (!host) return;
    swipeUp = cls("UISwipeGestureRecognizer").alloc().initWithTarget_action_(ctrl, "setTitle:");
    swipeUp.setDirection_(4);
    host.addGestureRecognizer_(swipeUp);
    swipeDown = cls("UISwipeGestureRecognizer").alloc().initWithTarget_action_(ctrl, "setTitle:");
    swipeDown.setDirection_(8);
    host.addGestureRecognizer_(swipeDown);
    gesturesDone = true;
    log("AppDrawer: gestures added");
  } catch (e) { logErr("setupGestures", e); }
}

// ---------- the one hook: the sender arrives as the argument of setTitle: ----------

function handlePan(g) { try { const st = Number(g.state()); const tr = g.translationInView_(panel); const ty = (tr && tr.length > 1) ? Number(tr[1]) : 0; if ((st === 1 || st === 2) && ty > 0) panel.setFrame_([0, panelTop + ty, device.width, device.height - panelTop]); if (st === 3) { if (ty > 120) closeDrawer(); else panel.setFrame_([0, panelTop, device.width, device.height - panelTop]); } if (st === 4 || st === 5) { if (panel) panel.setFrame_([0, panelTop, device.width, device.height - panelTop]); } } catch (e) { logErr("pan", e); } }

function stopFling() { try { if (flingTimer) { flingTimer.invalidate(); flingTimer = null; } } catch (e) {} flingV = 0; }
function flingTick() { try { if (!scrollView) { stopFling(); return; } const co = scrollView.contentOffset(); let y = (co && co.length > 1) ? Number(co[1]) : 0; y = y - flingV / 60; if (y < 0) { y = 0; flingV = 0; } if (y > maxOffset) { y = maxOffset; flingV = 0; } scrollView.setContentOffset_([0, y]); flingV = flingV * 0.94; if (Math.abs(flingV) < 40) stopFling(); } catch (e) { logErr("fling", e); stopFling(); } }
function startFling(v) { stopFling(); if (Math.abs(v) < 120) return; flingV = v; try { flingTimer = cls("NSTimer").scheduledTimerWithTimeInterval_target_selector_userInfo_repeats_(0.016, ctrl, "setTitle:", null, true); } catch (e) { logErr("timer", e); } }
function handleScrollPan(g) { try { const st = Number(g.state()); const tr = g.translationInView_(scrollView); const ty = (tr && tr.length > 1) ? Number(tr[1]) : 0; if (st === 1) { stopFling(); const co = scrollView.contentOffset(); scrollStart = (co && co.length > 1) ? Number(co[1]) : 0; } if (st === 2) { let y = scrollStart - ty; if (y < 0) y = 0; if (y > maxOffset) y = maxOffset; scrollView.setContentOffset_([0, y]); } if (st === 3) { const vel = g.velocityInView_(scrollView); const vy = (vel && vel.length > 1) ? Number(vel[1]) : 0; startFling(vy); } } catch (e) { logErr("scroll pan", e); } }
function stopOpenAnim() { try { if (openTimer) { openTimer.invalidate(); openTimer = null; } } catch (e) {} }
function openTick() { try { if (!panel) { stopOpenAnim(); return; } const t = Math.min(1, (Date.now() - openT0) / 1000 / openDur); const k = (1 - t) * (1 - t); panel.setFrame_([0, panelTop + openFrom * k, device.width, device.height - panelTop]); panel.setAlpha_(Math.min(1, 0.45 + 0.9 * t)); if (t >= 1) { panel.setFrame_([0, panelTop, device.width, device.height - panelTop]); panel.setAlpha_(1); stopOpenAnim(); } } catch (e) { logErr("open anim", e); stopOpenAnim(); try { if (panel) { panel.setAlpha_(1); panel.setFrame_([0, panelTop, device.width, device.height - panelTop]); } } catch (x) {} } }
function startOpenAnim() { stopOpenAnim(); try { openT0 = Date.now(); panel.setAlpha_(0.45); panel.setFrame_([0, panelTop + openFrom, device.width, device.height - panelTop]); openTimer = cls("NSTimer").scheduledTimerWithTimeInterval_target_selector_userInfo_repeats_(0.016, ctrl, "setTitle:", null, true); log("AppDrawer: open anim"); } catch (e) { logErr("open anim start", e); try { panel.setAlpha_(1); panel.setFrame_([0, panelTop, device.width, device.height - panelTop]); } catch (x) {} } }
function switcherVisible() { try { const app = cls("UIApplication").sharedApplication(); const ws = app.windows(); const n = appCount(ws); for (let i = 0; i < n; i++) { const w = appAt(ws, i); if (!w) continue; if (safe(() => !!w.isHidden(), false)) continue; if (Number(safe(() => w.alpha(), 1)) < 0.05) continue; let nm = ""; try { nm = String(w.class()); } catch (e) { nm = String(w); } if (nm.indexOf("Switcher") >= 0) return true; } } catch (e) { logErr("switcher", e); } return false; }
function watchTick() { try { if (!open) { stopWatch(); return; } if (switcherVisible()) { log("AppDrawer: switcher -> close"); closeDrawer(); } } catch (e) { logErr("watch", e); } }
function stopWatch() { try { if (watchTimer) { watchTimer.invalidate(); watchTimer = null; } } catch (e) {} }
function startWatch() { stopWatch(); try { watchTimer = cls("NSTimer").scheduledTimerWithTimeInterval_target_selector_userInfo_repeats_(0.3, ctrl, "setTitle:", null, true); } catch (e) { logErr("watch start", e); } }
function addDockHint() { if (dockHint) return; try { const host = hostView(); if (!host) return; const W = device.width, H = device.height; let cx = W / 2, cy = H - 132; try { const dv = views("SBDockIconListView"); if (dv && dv.length) { const d0 = dv[0]; const b = d0.bounds(); const r = d0.convertRect_toView_(b, host); if (r && r.length === 4) { cx = Number(r[0]) + Number(r[2]) / 2; cy = Number(r[1]) - 16; } } } catch (e0) {} const lab = cls("UILabel").alloc().init(); lab.setFrame_([cx - 26, cy - 11, 52, 22]); lab.setText_("⌃"); lab.setFont_(cls("UIFont").boldSystemFontOfSize_(16)); lab.setTextColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.85)); lab.setTextAlignment_(1); lab.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.22)); lab.setClipsToBounds_(true); try { lab.layer().setCornerRadius_(11); } catch (e1) {} host.addSubview_(lab); const btn = cls("UIButton").buttonWithType_(0); btn.setFrame_([cx - 26, cy - 11, 52, 22]); btn.setTag_(888); btn.setBackgroundColor_(cls("UIColor").clearColor()); btn.addTarget_action_forControlEvents_(ctrl, "setTitle:", 1 << 6); host.addSubview_(btn); dockHint = btn; log("AppDrawer: dock hint"); } catch (e) { logErr("dock hint", e); } }
function main() {
  ctrl = cls("UIViewController").alloc().init();
  log("AppDrawer: ctrl " + (ctrl ? "ok" : "none"));

  hook("UIViewController", "setTitle:", (self, orig, arg) => {
    try {
      if (arg) {
        const isButton = safe(() => !!arg.isKindOfClass_(cls("UIButton")), false);
        if (isButton && safe(() => Number(arg.tag()) === 888, false)) { openDrawer(); return; }
        if (isButton && panel) {
          const ours = safe(() => !!arg.isDescendantOfView_(panel), false);
          if (ours) {
            const t = Number(arg.tag());
            if (t < 0) closeDrawer(); else openApp(t);
            return;
          }
        }
        const isSwipe = safe(() => !!arg.isKindOfClass_(cls("UISwipeGestureRecognizer")), false);
        if (isSwipe) {
          const mine = safe(() => (!!swipeUp && !!arg.isEqual_(swipeUp)) || (!!swipeDown && !!arg.isEqual_(swipeDown)), false);
          if (mine) {
            const dir = Number(arg.direction());
            if (dir === 4) toggle(); else if (dir === 8) closeDrawer();
            return;
          }
        }
      const isPan = safe(() => !!arg.isKindOfClass_(cls("UIPanGestureRecognizer")), false);
      if (isPan && dragPan && safe(() => !!arg.isEqual_(dragPan), false)) { handlePan(arg); return; }
      if (isPan && scrollPan && safe(() => !!arg.isEqual_(scrollPan), false)) { handleScrollPan(arg); return; }
      const isTimer = safe(() => !!arg.isKindOfClass_(cls("NSTimer")), false);
      if (isTimer && flingTimer && safe(() => !!arg.isEqual_(flingTimer), false)) { flingTick(); return; }
      if (isTimer && openTimer && safe(() => !!arg.isEqual_(openTimer), false)) { openTick(); return; }
      }
    } catch (e) { logErr("hook", e); }
    orig(arg);
  });
  log("AppDrawer: hook installed");

}

try {
  main();
  setupGestures();
  addDockHint();
  onPrefs(() => { if (open) closeDrawer(); });
  onSwitch((on) => {
    switchedOn = !!on;
    if (!switchedOn) { closeDrawer(); if (swipeUp) swipeUp.setEnabled_(false); if (swipeDown) swipeDown.setEnabled_(false); }
    else if (swipeUp) { swipeUp.setEnabled_(true); if (swipeDown) swipeDown.setEnabled_(true); }
  });
} catch (e) { logErr("startup", e); }

log("AppDrawer: ready 0.9");
