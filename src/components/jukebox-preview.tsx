"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

const formatTime = (seconds: number) => {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

export function JukeboxPreview({ source, enabled, onPlayingChange }: {
  source: string | null;
  enabled: boolean;
  onPlayingChange: (playing: boolean) => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [unavailable, setUnavailable] = useState(!source);
  const [paused, setPaused] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const element = audio.current;
    return () => { element?.pause(); };
  }, [enabled]);

  const activity = (value: boolean) => { setPlaying(value); onPlayingChange(value); };
  const failed = () => {
    activity(false);
    setPaused(true);
    setUnavailable(true);
  };
  const toggle = async () => {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) { element.pause(); return; }
    if (element.ended) element.currentTime = 0;
    try { await element.play(); }
    catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) failed();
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

  return <section className="jb-preview" aria-label="Lecteur d’extrait Deezer" data-playing={enabled && playing}>
    <header>
      <span className="eyebrow">Extrait Deezer</span>
      <span className="jb-preview__levels" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
    </header>
    {unavailable ? <p className="jb-muted" role="status">Extrait indisponible. Le titre complet est sur Deezer.</p> : <>
      {enabled && source && <audio ref={audio} preload="metadata" src={source} hidden
        onPlay={() => setPaused(false)}
        onPlaying={() => activity(true)}
        onWaiting={() => activity(false)}
        onSeeking={() => activity(false)}
        onSeeked={event => {
          updateTime(event.currentTarget);
          activity(!event.currentTarget.paused && event.currentTarget.readyState >= 3);
        }}
        onPause={() => { setPaused(true); activity(false); }}
        onEnded={event => { updateTime(event.currentTarget); setPaused(true); activity(false); }}
        onEmptied={() => { setTime(0); setDuration(0); setPaused(true); activity(false); }}
        onError={failed}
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
