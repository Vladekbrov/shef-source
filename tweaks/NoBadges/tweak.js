// NoBadges — hides the red number badges on home screen icons.
// Port of the classic NoBadges jailbreak tweak to the jinsb script engine.

const opacity = () => Number(pref("opacity")) / 100;

// SpringBoard sets the badge's alpha when it appears and during animations — scale it.
hook("SBIconBadgeView", "setAlpha:", (self, orig, alpha) => {
  orig(alpha * opacity());
});

// Badges already on screen: pass alpha=1 again so the hook above runs on them.
function refresh() {
  for (const badge of views("SBIconBadgeView")) {
    whenGone(badge, "setAlpha:", 1);
    badge.setAlpha_(1);
  }
}

refresh();
onPrefs(refresh);
onSwitch(refresh);
every(5, refresh);
