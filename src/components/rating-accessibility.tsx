"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { RatingValue } from "@/components/rating-display";
import { ratingPreviewScores } from "@/lib/rating-color";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";

const preferenceKey = (id: string) => `dolziklub:rating-palette:v1:${id}`;
type Preference = { ownerId: string; enabled: boolean; unsaved?: boolean };
const RatingAccessibility = createContext<{
  preference: Preference | null; toggle: (enabled: boolean) => void;
}>({ preference: null, toggle: () => undefined });

export function RatingAccessibilityProvider({ children, disabled }: { children: ReactNode; disabled: boolean }) {
  const [stored, setStored] = useState<Preference | null>(null);
  const preference = disabled ? null : stored;

  useLayoutEffect(() => {
    if (preference?.enabled) document.documentElement.dataset.ratingPalette = "accessible";
    else delete document.documentElement.dataset.ratingPalette;
    return () => { delete document.documentElement.dataset.ratingPalette; };
  }, [preference?.enabled]);

  useEffect(() => {
    if (disabled || !isSupabaseConfigured()) return;
    let viewer: string | null = null;
    let resolved = false;
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    const client = getSupabaseBrowserClient();
    const check = () => {
      request?.abort();
      clearTimeout(timer);
      if (!viewer) return;
      const expected = viewer;
      const controller = new AbortController();
      request = controller;
      timer = setTimeout(async () => {
        try {
          const result = await fetch("/api/account/rating-accessibility", { cache: "no-store", signal: controller.signal });
          const payload = result.ok ? await result.json() : null;
          if (!active || controller.signal.aborted || viewer !== expected) return;
          resolved = result.ok;
          if (payload?.ownerId !== expected) { setStored(null); return; }
          let enabled = false;
          try { enabled = localStorage.getItem(preferenceKey(expected)) === "on"; } catch { /* Optional local preference. */ }
          setStored(current => current?.ownerId === expected && current.unsaved ? current : { ownerId: expected, enabled });
        } catch { if (active && !controller.signal.aborted) setStored(null); }
      }, 0);
    };
    const { data: listener } = client.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      const id = event === "SIGNED_OUT" ? null : session?.user.id ?? null;
      if (id === viewer) return;
      viewer = id;
      resolved = false;
      setStored(null);
      check();
    });
    const onStorage = (event: StorageEvent) => {
      if (viewer && (!event.key || event.key === preferenceKey(viewer))) {
        setStored(current => current && current.ownerId === viewer
          ? { ...current, enabled: event.newValue === "on", unsaved: false } : current);
      }
    };
    const onVisibility = () => { if (!document.hidden && viewer && !resolved) check(); };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      clearTimeout(timer);
      request?.abort();
      listener.subscription.unsubscribe();
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [disabled]);

  useEffect(() => {
    if (!disabled) return;
    const clear = window.setTimeout(() => setStored(null), 0);
    return () => window.clearTimeout(clear);
  }, [disabled]);

  function toggle(enabled: boolean) {
    if (!preference) return;
    let unsaved = false;
    try {
      if (enabled) localStorage.setItem(preferenceKey(preference.ownerId), "on");
      else localStorage.removeItem(preferenceKey(preference.ownerId));
    } catch { unsaved = true; }
    setStored({ ...preference, enabled, unsaved });
  }

  return <RatingAccessibility.Provider value={{ preference, toggle }}>{children}</RatingAccessibility.Provider>;
}

export function RatingAccessibilitySettings() {
  const { preference, toggle } = useContext(RatingAccessibility);
  if (!preference) return null;
  return <section className="auth-panel rating-accessibility" aria-labelledby="rating-accessibility-heading">
    <h2 id="rating-accessibility-heading">Accessibilité</h2>
    <label className="rating-accessibility__toggle">
      <input type="checkbox" role="switch" checked={preference.enabled} onChange={event => toggle(event.target.checked)}
        aria-describedby="rating-accessibility-help" />
      Mode daltonien — couleurs des notes
    </label>
    <p id="rating-accessibility-help">Remplace le dégradé rouge-vert des notes par une palette alternative. Ce réglage ne concerne que ton affichage.</p>
    <small>Ce réglage est mémorisé sur ce navigateur.</small>
    <ul className="rating-accessibility__preview" aria-label="Aperçu de la palette des notes">
      {ratingPreviewScores.map(score => <li key={score}><RatingValue rating={score}>{String(score).replace(".", ",")}/5</RatingValue></li>)}
    </ul>
    {preference.unsaved && <p role="status">Le navigateur a bloqué la mémorisation. Le réglage s’applique jusqu’au prochain rechargement.</p>}
  </section>;
}
