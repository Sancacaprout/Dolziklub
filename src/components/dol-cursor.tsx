"use client";

import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";

const preferenceKey = (id: string) => "dolziklub:cursor:v1:" + id;
const originalAccent = "#d7462e";
const artwork = [
  { property: "--dol-cursor-custom-arrow", url: "/cursors/dol-arrow.svg" },
  { property: "--dol-cursor-custom-click", url: "/cursors/dol-click.svg" },
] as const;

let templates: Promise<string[]> | undefined;
function loadArtwork() {
  templates ??= Promise.all(artwork.map(async item => {
    const response = await fetch(item.url);
    if (!response.ok) throw new Error("Cursor image unavailable");
    return response.text();
  })).catch(error => {
    templates = undefined;
    throw error;
  });
  return templates;
}

type Preference = { member: string; enabled: boolean; unsaved?: boolean };
const DolCursor = createContext<{
  preference: Preference | null;
  toggle: (enabled: boolean) => void;
}>({ preference: null, toggle: () => undefined });

export function DolCursorProvider({ children, disabled, pathname }: {
  children: ReactNode;
  disabled: boolean;
  pathname: string;
}) {
  const [stored, setStored] = useState<Preference | null>(null);
  const preference = disabled ? null : stored;

  useEffect(() => {
    if (disabled || !isSupabaseConfigured()) return;
    let member: string | null = null;
    const { data: listener } = getSupabaseBrowserClient().auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      const current = session?.user.id ?? null;
      if (current === member) return;
      member = current;
      if (!current) {
        setStored(null);
        return;
      }
      let enabled = true;
      try { enabled = localStorage.getItem(preferenceKey(current)) !== "off"; } catch { /* Optional local preference. */ }
      setStored({ member: current, enabled });
    });
    const onStorage = (event: StorageEvent) => {
      if (!member || (event.key && event.key !== preferenceKey(member))) return;
      setStored(current => current?.member === member && current
        ? { ...current, enabled: event.newValue !== "off", unsaved: false }
        : current);
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listener.subscription.unsubscribe();
      window.removeEventListener("storage", onStorage);
    };
  }, [disabled]);

  useLayoutEffect(() => {
    if (!preference?.enabled) return;
    const root = document.documentElement;
    const body = document.body;
    const pointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const forcedColors = window.matchMedia("(forced-colors: active)");
    let chosenAccent: string | undefined;
    let frame = 0;
    let active = true;
    const clearArtwork = () => {
      for (const { property } of artwork) root.style.removeProperty(property);
    };

    const sync = () => {
      const supported = pointer.matches && !forcedColors.matches;
      body.toggleAttribute("data-dol-cursor", supported);
      const bodyStyle = getComputedStyle(body);
      const profile = body.querySelector(":scope > .profile-theme--full-page[data-profile-theme]");
      const accent = supported ? (
        bodyStyle.getPropertyValue("--jb-scene-accent") ||
        bodyStyle.getPropertyValue("--album-accent") ||
        (profile ? getComputedStyle(profile).getPropertyValue("--profile-accent") : "") ||
        bodyStyle.getPropertyValue("--red")
      ).trim().toLowerCase() : "";
      if (accent === chosenAccent) return;
      chosenAccent = accent;
      clearArtwork();
      if (accent === originalAccent || !/^#[a-f0-9]{3}(?:[a-f0-9]{3})?$/.test(accent)) return;
      void loadArtwork().then(sources => {
        if (!active || chosenAccent !== accent) return;
        artwork.forEach(({ property }, index) => {
          const svg = sources[index].replaceAll(originalAccent, accent);
          root.style.setProperty(property, 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")');
        });
      }).catch(() => undefined);
    };
    const refresh = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(sync);
    };
    const observer = new MutationObserver(refresh);
    observer.observe(body, { childList: true, attributes: true, attributeFilter: ["data-jb-atmosphere", "style"] });
    const album = body.querySelector(":scope > .album-page");
    if (album) observer.observe(album, { subtree: true, attributes: true, attributeFilter: ["data-cover-missing"] });
    const profile = body.querySelector(":scope > .profile-theme--full-page");
    if (profile) observer.observe(profile, { attributes: true, attributeFilter: ["data-profile-theme", "style"] });
    pointer.addEventListener("change", refresh);
    forcedColors.addEventListener("change", refresh);
    sync();
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      pointer.removeEventListener("change", refresh);
      forcedColors.removeEventListener("change", refresh);
      body.removeAttribute("data-dol-cursor");
      clearArtwork();
    };
  }, [pathname, preference?.enabled]);

  function toggle(enabled: boolean) {
    if (!preference) return;
    let unsaved = false;
    try {
      if (enabled) localStorage.removeItem(preferenceKey(preference.member));
      else localStorage.setItem(preferenceKey(preference.member), "off");
    } catch { unsaved = true; }
    setStored({ ...preference, enabled, unsaved });
  }

  return <DolCursor.Provider value={{ preference, toggle }}>{children}</DolCursor.Provider>;
}

export function DolCursorSettings() {
  const { preference, toggle } = useContext(DolCursor);
  if (!preference) return null;
  return <section className="auth-panel dol-cursor-settings" aria-labelledby="dol-cursor-title">
    <h2 id="dol-cursor-title">Curseur de souris</h2>
    <label>
      <input type="checkbox" role="switch" checked={preference.enabled} onChange={event => toggle(event.target.checked)}
        aria-describedby="dol-cursor-help" />
      Curseur DOL ZIKLUB
    </label>
    <p id="dol-cursor-help">Ce réglage est mémorisé sur ce navigateur et s’applique aux souris et pavés tactiles compatibles.</p>
    {preference.unsaved && <p role="status">Le navigateur a bloqué la mémorisation. Le réglage s’applique jusqu’au prochain rechargement.</p>}
  </section>;
}
