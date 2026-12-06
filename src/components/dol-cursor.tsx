"use client";

import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { RatingAccessibilitySettings } from "@/components/rating-accessibility";
import { jukeboxContrast } from "@/lib/jukebox-appearance";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";

const preferenceKey = (id: string) => "dolziklub:cursor:v1:" + id;
const originalAccent = "#d7462e";
const darkOutline = "#181614";
const pointerShell = "#fff8ef";
const pointerQuery = "(any-hover: hover) and (any-pointer: fine)";
const paletteImages = new Map<string, ReturnType<typeof preloadImages>>();
const artwork = [
  { property: "--dol-cursor-custom-arrow", url: "/cursors/dol-arrow.svg" },
  { property: "--dol-cursor-custom-click", url: "/cursors/dol-click.svg" },
  { property: "--dol-cursor-custom-pressed", url: "/cursors/dol-click-pressed.svg", optional: true },
] as const;

function preloadImages(urls: (string | null)[]) {
  return Promise.all(urls.map((url, index) => {
    if (!url) return null;
    const loaded = new Promise<string>((resolve, reject) => {
      const image = new window.Image();
      image.onload = () => resolve(url);
      image.onerror = reject;
      image.src = url;
    });
    return "optional" in artwork[index] ? loaded.catch(() => null) : loaded;
  }));
}

let templates: Promise<(string | null)[]> | undefined;
function loadArtwork() {
  templates ??= Promise.all(artwork.map(async item => {
    try {
      const response = await fetch(item.url);
      if (!response.ok) throw new Error("Cursor image unavailable");
      return await response.text();
    } catch (error) {
      if ("optional" in item) return null;
      throw error;
    }
  })).catch(error => {
    templates = undefined;
    throw error;
  });
  return templates;
}

function hex(raw: string) {
  const value = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(value)) return value;
  return /^#[0-9a-f]{3}$/.test(value) ? "#" + [...value.slice(1)].map(char => char + char).join("") : null;
}

function cursorPalette(body: HTMLElement, profile: Element | null) {
  const style = getComputedStyle(body);
  const local = profile ? getComputedStyle(profile) : null;
  const accent = hex(style.getPropertyValue("--jb-scene-accent")) ?? hex(style.getPropertyValue("--album-accent"))
    ?? hex(local?.getPropertyValue("--profile-accent") ?? "") ?? originalAccent;

  const target = jukeboxContrast(accent, pointerShell) < 2.4 ? 0 : 255;
  const channels = [1, 3, 5].map(index => parseInt(accent.slice(index, index + 2), 16));
  for (const weight of [0, .2, .4, .6, .8]) {
    const fill = "#" + channels.map(channel => Math.round(channel + (target - channel) * weight).toString(16).padStart(2, "0")).join("");
    if (jukeboxContrast(fill, pointerShell) >= 2.4 && jukeboxContrast(fill, darkOutline) >= 2.4) return fill;
  }
  return originalAccent;
}

function preparedPalette(fill: string) {
  const saved = paletteImages.get(fill);
  if (saved) return saved;
  const pending = loadArtwork().then(sources => preloadImages(sources.map(source => {
    return source ? "data:image/svg+xml," + encodeURIComponent(source.replaceAll(originalAccent, fill)) : null;
  }))).catch(error => {
    paletteImages.delete(fill);
    throw error;
  });
  if (paletteImages.size >= 16) {
    const oldest = paletteImages.keys().next().value;
    if (oldest) paletteImages.delete(oldest);
  }
  paletteImages.set(fill, pending);
  return pending;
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
  const syncAfterNavigation = useRef<(() => void) | null>(null);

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
    const pointer = window.matchMedia(pointerQuery);
    const forcedColors = window.matchMedia("(forced-colors: active)");
    let requestedPalette: string | null = null;
    let baseline: ReturnType<typeof preloadImages> | undefined;
    let frame = 0;
    let active = true;
    let observedAlbum: Element | null = null;
    let observedProfile: Element | null = null;

    const refresh = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(sync);
    };
    const sceneObserver = new MutationObserver(refresh);
    function sync() {
      if (!pointer.matches || forcedColors.matches) {
        requestedPalette = null;
        body.removeAttribute("data-dol-cursor");
        return;
      }

      const album = body.querySelector(":scope > .album-page");
      const profile = body.querySelector(":scope > .profile-theme--full-page");
      if (album !== observedAlbum || profile !== observedProfile) {
        sceneObserver.disconnect();
        if (album) sceneObserver.observe(album, { subtree: true, attributes: true, attributeFilter: ["data-cover-missing"] });
        if (profile) sceneObserver.observe(profile, { attributes: true, attributeFilter: ["data-profile-theme", "style"] });
        observedAlbum = album;
        observedProfile = profile;
      }

      const key = cursorPalette(body, profile);
      if (key === requestedPalette) return;
      requestedPalette = key;
      baseline ??= preloadImages(artwork.map(item => item.url)).catch(error => {
        baseline = undefined;
        throw error;
      });
      const publish = (images: (string | null)[]) => {
        if (!active || requestedPalette !== key) return;
        artwork.forEach(({ property }, index) => {
          const image = images[index];
          if (image) root.style.setProperty(property, 'url("' + image + '")');
          else root.style.removeProperty(property);
        });
        body.setAttribute("data-dol-cursor", "");
      };
      const localAssets = baseline;
      const available = key === originalAccent ? localAssets : preparedPalette(key).catch(() => localAssets);
      void available.then(publish, () => {
        if (!active || requestedPalette !== key) return;
        requestedPalette = null;
        body.removeAttribute("data-dol-cursor");
      });
      // Keep local assets warm even when a contrasting variant can be used first.
      void localAssets.catch(() => undefined);
    }

    const observer = new MutationObserver(refresh);
    observer.observe(body, { childList: true, attributes: true, attributeFilter: ["data-jb-atmosphere", "style"] });
    pointer.addEventListener("change", refresh);
    forcedColors.addEventListener("change", refresh);
    window.addEventListener("focus", refresh);
    syncAfterNavigation.current = refresh;
    sync();
    return () => {
      active = false;
      syncAfterNavigation.current = null;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      sceneObserver.disconnect();
      pointer.removeEventListener("change", refresh);
      forcedColors.removeEventListener("change", refresh);
      window.removeEventListener("focus", refresh);
      body.removeAttribute("data-dol-cursor");
      for (const { property } of artwork) root.style.removeProperty(property);
    };
  }, [preference?.enabled]);

  useLayoutEffect(() => { syncAfterNavigation.current?.(); }, [pathname]);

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

export function ProfileDisplayPreferences() {
  const { preference, toggle } = useContext(DolCursor);
  if (!preference) return null;
  return <section className="display-preferences" aria-labelledby="display-preferences-title">
    <header>
      <h2 id="display-preferences-title">Préférences d’affichage</h2>
      <p>Réglages mémorisés sur ce navigateur.</p>
    </header>
    <div className="display-preferences__row">
      <label className="display-preferences__control">
        <span>
          <strong id="dol-cursor-title"><svg className="display-preferences__mouse" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="3.5" y="1.5" width="9" height="13" rx="4.5" fill="none" stroke="currentColor" />
            <path d="M8 3.75v3" stroke="currentColor" strokeLinecap="round" />
          </svg>Curseur DOL ZIKLUB</strong>
          <span id="dol-cursor-help">Utilise le curseur personnalisé du DOL sur cet appareil.</span>
        </span>
        <input type="checkbox" role="switch" checked={preference.enabled} onChange={event => toggle(event.target.checked)}
          aria-labelledby="dol-cursor-title" aria-describedby="dol-cursor-help" />
      </label>
      <div className="display-preferences__cursor-preview" aria-hidden="true">
        {artwork.slice(0, 2).map(({ url }) => <Image key={url} src={url} width={28} height={28} alt="" unoptimized />)}
      </div>
      {preference.unsaved && <p role="status">Ce réglage s’applique jusqu’au prochain rechargement.</p>}
    </div>
    <RatingAccessibilitySettings />
  </section>;
}
