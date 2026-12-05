"use client";

/* eslint-disable @next/next/no-img-element -- Deezer supplies the cover URLs. */
import { useState } from "react";
import { durationLabel, type JukeboxTrack } from "@/lib/jukebox";
import { sundaySlots, type TestReviews } from "@/lib/jukebox-simulation";
import { JukeboxPreview } from "@/components/jukebox-preview";

export function JukeboxSundayTest({ tracks, reviews, onPick, onRate, onGenerate, onClear, onStart, onReset, message, accelerated = false }: {
  tracks: (JukeboxTrack | null)[];
  reviews: TestReviews;
  onPick: (index: number) => void;
  onRate: (trackId: number, reviewId: string, rating: number) => void;
  onGenerate: () => void;
  onClear: () => void;
  onStart: () => void;
  onReset: () => void;
  message: string;
  accelerated?: boolean;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const ready = tracks.every(Boolean) && new Set(tracks.map(track => track?.id)).size === tracks.length;
  const hasReviews = Object.values(reviews).some(items => items.length);
  return <section className="jb-panel jb-sunday-test" aria-labelledby="jb-sunday-test-title">
    <h2 id="jb-sunday-test-title">Préparer la semaine simulée</h2>
    <div className="jb-sunday-test__tracks">
      {sundaySlots.map((label, index) => {
        const track = tracks[index];
        return <section key={label} className="jb-sunday-test__track" aria-label={label}>
          <h3>{label}</h3>
          {track && <div className="jb-selected">
            {track.cover && <img src={track.cover} alt="" width={64} height={64} />}
            <div><b>{track.title}</b><br />{track.artist}
              <small>{[track.album,track.year,durationLabel(track.duration)].filter(Boolean).join(" · ")}</small>
            </div>
          </div>}
          <button type="button" className="button button--dark" onClick={() => {setPreview(null);onPick(index);}}>
            {track ? "Remplacer" : "Choisir sur Deezer"}<span className="jb-sr-only"> {label}</span>
          </button>
          {track && <button type="button" className="text-link jb-sunday-test__listen"
            aria-expanded={preview === index} onClick={() => setPreview(preview === index ? null : index)}>
            {preview === index ? "Fermer le lecteur" : "Ouvrir l’extrait"}
          </button>}
          {track && preview === index && <JukeboxPreview key={`${track.id}:${track.preview ?? ""}`} trackId={track.id} source={track.preview} enabled test onPlayingChange={() => {}} />}
          {!accelerated && track && !!reviews[track.id]?.length && <ul className="jb-sunday-test__reviews">
            {reviews[track.id].map(review => <li key={review.id}>
              <label>{review.author.name}
                <select value={review.rating} aria-label={`Note de ${review.author.name} pour ${track.title}`}
                  onChange={event => onRate(track.id, review.id, Number(event.target.value))}>
                  {Array.from({ length: 11 }, (_, i) => <option key={i} value={i / 2}>{(i / 2).toLocaleString("fr-FR")} / 5</option>)}
                </select>
              </label>
              <p>{review.comment}</p>
            </li>)}
          </ul>}
        </section>;
      })}
    </div>
    {message && <p role="status">{message}</p>}
    <div className="jb-inks">
      <button type="button" className="button" disabled={!ready} onClick={onStart}>{accelerated ? "Lancer la semaine accélérée" : "Simuler le bilan du dimanche"}</button>
      {!accelerated && <><button type="button" className="button button--dark" disabled={!ready} onClick={onGenerate}>
        {hasReviews ? "Régénérer les verdicts fictifs" : "Générer des verdicts fictifs"}
      </button>
      <button type="button" className="button button--dark" disabled={!hasReviews} onClick={onClear}>Effacer les verdicts fictifs</button></>}
      <button type="button" className="button button--dark" disabled={!tracks.some(Boolean)} onClick={() => {setPreview(null);onReset();}}>Réinitialiser la semaine</button>
    </div>
  </section>;
}
