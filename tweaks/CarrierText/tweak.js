// CarrierText — shows your own text instead of the carrier name in the status bar.
let orig = null, shown = null;
const want = () => { const t = pref("text"); return (typeof t === "string" && t.length > 0) ? t : null; };
function paint() {
  const w = want();
  for (const v of views("_UIStatusBarStringView")) {
    const t = v.text();
    if (typeof t !== "string") continue;
    if (t === shown || (orig !== null && t === orig)) { const n = w || orig; if (n && t !== n) v.setText_(n); }
  }
  shown = w;
}
for (const n of ["_UIStatusBarDataCellularEntry", "STUIStatusBarDataCellularEntry"]) {
  if (!cls(n)) continue;
  hook(n, "setString:", (s, o, val) => { const w = want(); if (typeof val === "string" && val.length > 0 && val !== w) orig = val; if (w) { shown = w; o(w); } else o(val); });
  log("CarrierText: hooked " + n);
}
if (cls("_UIStatusBarStringView")) {
  hook("_UIStatusBarStringView", "setText:", (s, o, t) => { const w = want(); if (w && orig !== null && typeof t === "string" && t === orig) { shown = w; o(w); return; } o(t); });
}
onPrefs(paint);
onSwitch(paint);
every(5, paint);
log("CarrierText: ready");
