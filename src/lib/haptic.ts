"use client";

/**
 * A small tap of vibration, like Things when a swipe passes the point where it will act.
 * Android: the Vibration API. iPhone (Safari 18 / iOS 18 and up, the home-screen app too):
 * Safari has no Vibration API, but flipping an iOS switch (<input type="checkbox" switch>)
 * gives the system's light tap, so a hidden one is flipped. Anything else just does nothing.
 */
export function haptic() {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator && navigator.vibrate(12)) return;
    const label = document.createElement("label");
    label.ariaHidden = "true";
    label.style.display = "none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    label.appendChild(input);
    // Nothing else on the page should hear this click.
    label.addEventListener("click", (e) => e.stopPropagation());
    document.body.appendChild(label);
    label.click();
    label.remove();
  } catch {
    // No vibration here; that's fine.
  }
}
