"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { surfaceTextureProps } from "@/lib/jukebox-visual-theme";

const formatTime = (seconds: number) => {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

type PreviewStatus = "ready" | "checking" | "missing" | "restricted" | "error";

export function JukeboxPreview({ trackId, source, enabled, test, publicPlayback = false, onPlayingChange, texture }: {
  trackId: number;
  source: string | null;
  enabled: boolean;
  test: boolean;
  publicPlayback?: boolean;
  texture?: ReturnType<typeof surfaceTextureProps>;
  onPlayingChange: (playing: boolean) => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [replacement, setReplacement] = useState<{url: string; original: string | null} | null>(null);
  const [status, setStatus] = useState<PreviewStatus | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const bufferTimer = useRef<number | null>(null);
  const requested = useRef<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const originalKey = String(trackId) + "|" + (source ?? "");
  const url = replacement?.original === source ? replacement.url : source;
  const availability = status ?? (url ? "ready" : "missing");
  const [paused, setPaused] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const element = audio.current;
    return () => {
      element?.pause();
      if (bufferTimer.current !== null) window.clearTimeout(bufferTimer.current);
      bufferTimer.current = null;
    };
  }, [enabled, url]);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, [enabled, originalKey]);

  const activity = (value: boolean) => { setPlaying(value); onPlayingChange(value); };
  const checkPreview = async () => {
    if (!enabled || publicPlayback || request.current) return;
    if (requested.current === originalKey) {
      setStatus("error");
      return;
    }
    requested.current = originalKey;
    setStatus("checking");
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => {
      if (request.current !== controller) return;
      controller.abort();
      setStatus("error");
    }, 6_500);
    try {
      const response = await fetch("/api/jukebox" + (test ? "?test=1" : ""), {
        method:"POST", headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({ action:"preview", trackId }),
        signal:controller.signal,
      });
      if (!response.ok) throw new Error("preview_check_failed");
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (typeof data.preview !== "string" || !data.preview) {
        setStatus(data.reason === "restricted" ? "restricted" : "missing");
        return;
      }
      setReplacement({url:data.preview, original:source});
      setStatus("ready");
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  };
  const stopBuffering = () => {
    if (bufferTimer.current !== null) window.clearTimeout(bufferTimer.current);
    bufferTimer.current = null;
    setBuffering(false);
  };
  const failed = () => {
    stopBuffering();
    activity(false);
    setPaused(true);
    setBlocked(false);
    setTime(0);
    setDuration(0);
    if (publicPlayback) setStatus("error");
    else void checkPreview();
  };
  const waitForAudio = () => {
    setBuffering(true);
    activity(false);
    if (bufferTimer.current === null) bufferTimer.current = window.setTimeout(failed, 8_000);
  };
  const toggle = async () => {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) { element.pause(); return; }
    if (element.ended) element.currentTime = 0;
    waitForAudio();
    try { await element.play(); }
    catch (error) {
      if (element !== audio.current) return;
      stopBuffering();
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        activity(false);
        setPaused(true);
        setBlocked(true);
      } else if (!(error instanceof DOMException && error.name === "AbortError")) failed();
    }
  };
  const updateTime = (element: HTMLAudioElement) => {
    setTime(element.currentTime);
    setDuration(Number.isFinite(element.duration) && element.duration > 0 ? element.duration : 0);
  };
  const toggleMute = () => {
    const element = audio.current;
    if (!element) return;
    if (element.volume === 0) element.volume = .7;
    element.muted = volume > 0 && !element.muted;
  };

  return <section className="jb-preview" {...texture} aria-label="Lecteur d’extrait Deezer" data-playing={enabled && playing}>
    <header>
      <span className="eyebrow">Extrait Deezer</span>
      <span className="jb-preview__levels" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
    </header>
    {availability !== "ready" ? <div className="jb-preview__notice">
      {availability === "checking" ? <p role="status">Vérification de l’extrait Deezer…</p> : <>
        <p role="status"><strong>Extrait indisponible</strong>{" · "}
          {availability === "restricted" ? "Deezer indique que ce morceau n’est pas lisible."
            : availability === "error" ? "L’extrait n’a pas pu être chargé ou vérifié."
            : status === "missing" ? "Deezer ne fournit pas d’extrait pour ce morceau."
            : "Aucun extrait enregistré pour ce morceau."}</p>
        {enabled && !publicPlayback && status === null && <button className="text-link jb-preview__retry"
          type="button" onClick={() => void checkPreview()}>Vérifier sur Deezer</button>}
      </>}
    </div> : <>
      {blocked && <p role="status">Le navigateur a bloqué la lecture. Appuie à nouveau sur Lecture.</p>}
      {buffering && <p role="status">Chargement de l’extrait…</p>}
      {enabled && url && <audio ref={audio} preload="metadata" src={url} hidden
        onPlay={() => { setBlocked(false); setPaused(false); }}
        onPlaying={() => { stopBuffering(); activity(true); }}
        onWaiting={event => { if (!event.currentTarget.paused) waitForAudio(); }}
        onSeeking={() => activity(false)}
        onSeeked={event => {
          updateTime(event.currentTarget);
          activity(!event.currentTarget.paused && event.currentTarget.readyState >= 3);
        }}
        onPause={() => { stopBuffering(); setPaused(true); activity(false); }}
        onEnded={event => { stopBuffering(); updateTime(event.currentTarget); setPaused(true); activity(false); }}
        onEmptied={() => { setTime(0); setDuration(0); setPaused(true); activity(false); }}
        onError={event => {
          if (event.currentTarget.error?.code !== 1) failed();
        }}
        onLoadedMetadata={event => updateTime(event.currentTarget)}
        onDurationChange={event => updateTime(event.currentTarget)}
        onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
        onVolumeChange={event => {
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }} />}
      <div className="jb-preview__transport">
        <button type="button" className="jb-preview__play" disabled={!enabled}
          aria-label={paused ? "Lire l’extrait" : "Mettre l’extrait en pause"} onClick={() => void toggle()}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
            {paused ? <path d="M8 5v14l11-7z" /> : <path d="M7 5h4v14H7zM14 5h4v14h-4z" />}
          </svg>
        </button>
        <div className="jb-preview__timeline">
          <input type="range" min={0} max={duration || 1} step={.1} value={Math.min(time, duration)} disabled={!enabled || !duration}
            aria-label="Position dans l’extrait" aria-valuetext={`${formatTime(time)} sur ${formatTime(duration)}`}
            style={{ "--jb-range-progress": `${duration ? Math.min(100, time / duration * 100) : 0}%` } as CSSProperties}
            onChange={event => {
              const element = audio.current;
              if (!element) return;
              element.currentTime = Number(event.target.value);
              updateTime(element);
            }} />
          <div className="jb-preview__times" aria-hidden="true"><span>{formatTime(time)}</span><span>{duration ? formatTime(duration) : "—"}</span></div>
        </div>
      </div>
      <div className="jb-preview__volume">
        <button type="button" aria-label={muted || volume === 0 ? "Rétablir le son" : "Couper le son"} disabled={!enabled} onClick={toggleMute}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 9h4l5-4v14l-5-4H3z" />
            {muted || volume === 0 ? <path d="m16 9 5 6m0-6-5 6"/> : <path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>}
          </svg>
        </button>
        <input type="range" min={0} max={100} value={muted ? 0 : Math.round(volume * 100)} aria-label="Volume de l’extrait" disabled={!enabled}
          style={{ "--jb-range-progress": `${muted ? 0 : volume * 100}%` } as CSSProperties}
          onChange={event => {
            if (!audio.current) return;
            audio.current.volume = Number(event.target.value) / 100;
            audio.current.muted = false;
          }} />
      </div>
    </>}
  </section>;
}
