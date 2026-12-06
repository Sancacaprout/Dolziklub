"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

export function useSiteNavigationAnchor() {
  return useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => "");
}

export function useSiteNavigationScroll(anchor: string, ready: boolean) {
  const last = useRef("");
  useEffect(() => {
    if (!anchor) {
      last.current = "";
      return;
    }
    if (!ready || last.current === anchor) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(anchor);
      if (!target) return;
      last.current = anchor;
      target.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [anchor, ready]);
}

export function clearSiteNavigationAnchor(anchors: readonly string[]) {
  if (!anchors.includes(window.location.hash.slice(1))) return;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  window.dispatchEvent(new Event("hashchange"));
}
