"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { JukeboxEntry, JukeboxTrack } from "@/lib/jukebox";

import { jukeboxSceneTiming, jukeboxVisualTheme } from "@/lib/jukebox-visual-theme";

type Phase = "preparing" | "outgoing" | "incoming" | "done" | "fallback";
type Scene = { key: string; phase: Phase; entry: JukeboxEntry | null };
const prepared = new Map<string, Promise<void>>();
const decoded = new Set<string>();

function prepareCover(url: string | null | undefined) {
  if (!url) return Promise.resolve();
  const cached = prepared.get(url);
  if (cached) return cached;
  const image = new Image();
  image.src = url;
  const task = image.decode().then(() => { decoded.add(url); }).catch(error => {
    prepared.delete(url);
    throw error;
  });
  if (prepared.size >= 16) {
    const oldest = prepared.keys().next().value;
    if (oldest) { prepared.delete(oldest); decoded.delete(oldest); }
  }
  prepared.set(url, task);
  return task;
}

function readSeen(key: string | null) {
  try { return key ? localStorage.getItem(key) : null; } catch { return null; }
}

function rememberEvent(key: string, value: string, body: Record<string, string>) {
  if (readSeen(key) === value) return;
  try { localStorage.setItem(key, value); } catch {}
  void fetch("/api/jukebox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => undefined);
}

function prepareFonts() {
  const styles = getComputedStyle(document.documentElement);
  return Promise.all(["--font-display", "--font-mono"].map(name =>
    document.fonts.load("700 2rem " + styles.getPropertyValue(name).trim())));
}

export function preloadJukeboxTracks(tracks: JukeboxTrack[]) {
  for (const track of tracks) {
    jukeboxVisualTheme(track.palette, track.id);
    void prepareCover(track.cover).catch(() => undefined);
  }
  void prepareFonts().catch(() => undefined);
}

type RevealOptions = {
  target: JukeboxEntry | null;
  previous: JukeboxEntry | null;
  memberId?: string;
  seen?: string | null;
  rehearsal?: number;
  viewRevision: number;
  allowCoverFallback?: boolean;
};

export function useJukeboxReveal({ target, previous, memberId, seen, rehearsal, viewRevision, allowCoverFallback = false }: RevealOptions) {
  const [scene, setScene] = useState<Scene | null>(null);
  const [attempt, setAttempt] = useState(0);
  const skipAction = useRef<(() => void) | null>(null);
  const eventKey = !target ? null : rehearsal !== undefined ? "test:" + rehearsal : memberId && seen !== target.id ? target.id : null;
  const key = eventKey ? `${eventKey}:${viewRevision}` : null;
  const storageKey = memberId ? "dol-ziklub:jukebox-reveal:" + memberId : null;
  const source = target?.track?.cover;
  const readInputs = useEffectEvent(() => ({ target, previous, seen }));
  const shown = key && scene?.key === key ? scene : null;
  const phase = !key ? "done" : shown?.phase ?? "preparing";
  const oldCover = previous?.track?.cover;
  const entry = shown?.entry ?? (!key ? target : phase === "preparing" && oldCover && decoded.has(oldCover) ? previous : null);

  useEffect(() => {
    if (!key) return;
    const { target: next, previous: old, seen: alreadySeen } = readInputs();
    if (!next) return;
    const nextId = next.id;
    const incomingTheme = jukeboxVisualTheme(next.track?.palette, next.track?.id);
    const outgoingTheme = jukeboxVisualTheme(old?.track?.palette, old?.track?.id);
    const sceneKey = key;
    let cancelled = false;
    let timer: number | undefined;
    let limit: number | undefined;
    let oldLimit: number | undefined;
    const visibility = new AbortController();
    let frame: number | undefined;

    function clearWork() {
      window.clearTimeout(timer);
      window.clearTimeout(limit);
      window.clearTimeout(oldLimit);
      visibility.abort();
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("storage", sync);
      skipAction.current = null;
    }
    function render(phase: Phase, entry: JukeboxEntry | null) {
      if (!cancelled) setScene({ key: sceneKey, phase, entry });
    }
    function remember() {
      if (!cancelled && storageKey) rememberEvent(storageKey, nextId, { action: "seen", id: nextId });
    }
    function visible() {
      if (document.hidden) {
        document.addEventListener("visibilitychange", visible);
        return;
      }
      document.removeEventListener("visibilitychange", visible);
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => {
          if (document.hidden) visible();
          else remember();
        });
      });
    }
    function finish(animated = true) {
      if (cancelled) return;
      clearWork();
      if (animated && !document.hidden) remember();
      render("done", next);
      if ((!animated || document.hidden) && storageKey) visible();
    }
    function sync(event: StorageEvent) {
      if (event.key !== storageKey || event.newValue !== nextId) return;
      clearWork();
      cancelled = true;
      setScene({ key: sceneKey, phase: "done", entry: next });
    }
    const start = window.setTimeout(async () => {
      if (alreadySeen === next.id || readSeen(storageKey) === next.id) {
        render("done", next);
        return;
      }
      if (storageKey) window.addEventListener("storage", sync);
      render("preparing", old?.track?.cover && decoded.has(old.track.cover) ? old : null);
      try {
        const ready = Promise.all([
          allowCoverFallback ? prepareCover(next.track?.cover).catch(() => undefined) : prepareCover(next.track?.cover),
          Promise.race([
            prepareCover(old?.track?.cover).then(() => old, () => null),
            new Promise<null>(resolve => { oldLimit = window.setTimeout(() => resolve(null), 1_200); }),
          ]),
          prepareFonts(),
        ]);
        const [, previousReady] = await Promise.race([
          ready,
          new Promise<never>((_, reject) => { limit = window.setTimeout(() => reject(new Error("not ready")), 4_500); }),
        ]);
        if (cancelled) return;
        window.clearTimeout(limit);
        window.clearTimeout(oldLimit);
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          finish(false);
          return;
        }
        const reveal = () => {
          render("incoming", next);
          timer = window.setTimeout(finish, incomingTheme.motion.incoming);
        };
        const begin = () => {
          if (cancelled || document.hidden) return;
          visibility.abort();
          skipAction.current = finish;
          if (previousReady) {
            render("outgoing", previousReady);
            timer = window.setTimeout(reveal, outgoingTheme.motion.outgoing);
          } else {
            reveal();
          }
        };
        if (document.hidden) document.addEventListener("visibilitychange", begin, { signal: visibility.signal });
        else begin();
      } catch {
        if (cancelled) return;
        window.clearTimeout(limit);
        window.clearTimeout(oldLimit);
        render("fallback", next);
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(start);
      clearWork();
    };
  }, [key, source, storageKey, attempt, allowCoverFallback]);

  return {
    entry, phase,
    skip: () => skipAction.current?.(),
    retry: () => { setScene(null); setAttempt(value => value + 1); },
  };
}


export function useJukeboxSundayReveal(week: string | undefined, covers: (string | null | undefined)[],
  memberId: string | undefined, seenWeek: string | null | undefined, rehearsal: number | undefined, allowCoverFallback = false) {
  const storageKey = memberId ? "dol-ziklub:jukebox-sunday:" + memberId : null;
  const key = week && (rehearsal !== undefined ? "test:" + rehearsal : storageKey && seenWeek !== week ? week : null);
  const [scene, setScene] = useState<{ key: string; phase: "revealing" | "done" } | null>(null);
  const skip = useRef<(() => void) | null>(null);
  const getCovers = useEffectEvent(() => covers);
  const phase = !key ? "done" : scene?.key === key ? scene.phase : "preparing";

  useEffect(() => {
    if (!key || !week) return;
    if (readSeen(storageKey) === week) {
      const frame = requestAnimationFrame(() => setScene({ key, phase: "done" }));
      return () => cancelAnimationFrame(frame);
    }
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    let frame: number | undefined;
    let ready = false;
    let started = false;
    let animated = false;
    const complete = (persist = true) => {
      if (signal.aborted) return;
      skip.current = null;
      window.clearTimeout(timer);
      setScene({ key, phase: "done" });
      if (persist && storageKey && !document.hidden) {
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            if (!document.hidden) rememberEvent(storageKey, week, { action: "seenSunday", week });
          });
        });
      }
    };
    const begin = () => {
      if (signal.aborted || started || !ready || document.hidden) return;
      started = true;
      if (!animated || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        complete();
        return;
      }
      setScene({ key, phase: "revealing" });
      skip.current = () => complete();
      timer = window.setTimeout(() => {
        if (!document.hidden) complete();
        else document.addEventListener("visibilitychange", () => complete(), { signal, once: true });
      }, jukeboxSceneTiming.sunday);
    };
    const prepared = (canAnimate: boolean) => {
      if (ready || signal.aborted) return;
      window.clearTimeout(timer);
      animated = canAnimate;
      ready = true;
      begin();
    };
    document.addEventListener("visibilitychange", begin, { signal });
    window.addEventListener("storage", event => {
      if (event.key === storageKey && event.newValue === week) {
        started = true;
        complete(false);
      }
    }, { signal });
    timer = window.setTimeout(() => prepared(allowCoverFallback), 3_800);
    const covers = getCovers().map(url => allowCoverFallback ? prepareCover(url).catch(() => undefined) : prepareCover(url));
    void Promise.all([prepareFonts(), ...covers])
      .then(() => prepared(true), () => prepared(false));
    return () => {
      controller.abort();
      skip.current = null;
      window.clearTimeout(timer);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [key, storageKey, week, allowCoverFallback]);

  return { phase, skip: () => skip.current?.() };
}

export function useJukeboxDetailAppearance(entry: JukeboxEntry | null) {
  const cover = entry?.track?.cover;
  const key = entry ? `${entry.id}:${entry.track?.id ?? ""}:${cover ?? ""}` : null;
  const [prepared, setPrepared] = useState<{ key: string; artwork: boolean } | null>(null);

  useEffect(() => {
    if (!key || !cover) return;
    let cancelled = false;
    const complete = (artwork: boolean) => {
      if (cancelled) return;
      cancelled = true;
      window.clearTimeout(timeout);
      setPrepared({ key, artwork });
    };
    const timeout = window.setTimeout(() => complete(false), 3_000);
    void prepareCover(cover).then(() => complete(true), () => complete(false));
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, [key, cover]);

  const result = prepared?.key === key ? prepared : null;
  return { ready: !cover || Boolean(result), palette: result?.artwork ? entry?.track?.palette : undefined };
}
