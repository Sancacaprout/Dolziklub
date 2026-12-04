"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import { parseAlbumLink, type ReserveAlbum, type ReserveEntry } from "@/lib/personal-album-reserve";
import { reserveRequest } from "@/lib/personal-album-reserve-client";

type Mode = "search" | "link" | "manual";

export function ReserveAddForm({ busy, onAdd, onClose }: {
  busy: boolean;
  onAdd: (input: Record<string, unknown>, done: (entry: ReserveEntry) => void) => Promise<void>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<Mode>("search");
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [year, setYear] = useState("");
  const [link, setLink] = useState("");
  const [results, setResults] = useState<ReserveAlbum[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const platform = parseAlbumLink(link)?.platform;
  const disabled = busy || looking;

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    if (mode === "manual") {
      await onAdd({ title, artist, year, link }, onClose);
      return;
    }
    if (mode === "link" && !platform) {
      setError("Colle un lien Deezer ou Spotify d’album valide.");
      return;
    }
    if (mode === "link" && platform === "spotify" && !title.trim() && !artist.trim()) {
      setError("Renseigne le titre ou l’artiste pour comparer les éditions, ou ajoute l’album à la main.");
      return;
    }
    setLooking(true);
    setError("");
    setResults(null);
    try {
      const result = await reserveRequest<{ candidates: ReserveAlbum[] }>({
        action: mode === "link" && platform === "deezer" ? "resolve" : "search",
        title, artist, link: mode === "link" ? link : "",
      });
      setResults(result.candidates);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Recherche indisponible.");
    } finally { setLooking(false); }
  }

  return <section className="reserve-search" aria-labelledby="reserve-add-title">
    <h2 id="reserve-add-title">Ajouter un album</h2>
    <form onSubmit={lookup}>
      <fieldset className="reserve-search__modes" disabled={disabled}>
        <legend>Méthode d’ajout</legend>
        {([["search", "Recherche Deezer"], ["link", "Lien Deezer ou Spotify"], ["manual", "Saisie manuelle"]] as const)
          .map(([value, name]) => <label key={value}><input name="reserve-mode" type="radio" checked={mode === value}
            onChange={() => { setMode(value); setError(""); setResults(null); }} /> {name}</label>)}
      </fieldset>
      <div className="reserve-search__fields">
        {mode !== "search" && <label>Lien d’album{mode === "manual" ? " (facultatif)" : ""}
          <input className="reserve-control" value={link} maxLength={1200} type="url" required={mode === "link"}
            onChange={event => { setLink(event.target.value); setResults(null); }} placeholder="https://…" disabled={disabled} />
        </label>}
        {(mode !== "link" || platform === "spotify") && <>
          <label>Titre<input className="reserve-control" value={title} onChange={event => { setTitle(event.target.value); setResults(null); }} maxLength={200} required={mode === "manual"} disabled={disabled} /></label>
          <label>Artiste<input className="reserve-control" value={artist} onChange={event => { setArtist(event.target.value); setResults(null); }} maxLength={150} required={mode === "manual"} disabled={disabled} /></label>
        </>}
        {mode === "manual" && <label>Année (facultative)<input className="reserve-control" inputMode="numeric"
          value={year} onChange={event => setYear(event.target.value)} pattern="[0-9]{4}" maxLength={4} disabled={disabled} /></label>}
      </div>
      {mode === "link" && platform === "spotify" && <p>Pour un lien Spotify, saisis le titre ou l’artiste pour comparer les résultats Deezer. Choisis l’édition exacte ou conserve le lien en saisie manuelle.</p>}
      <div className="reserve-card__actions">
        <button type="submit" className="button" disabled={disabled}>{looking ? "Recherche…" : mode === "manual" ? "Ajouter à ma réserve" : "Chercher l’album"}</button>
        <button type="button" className="reserve-control" disabled={disabled} onClick={onClose}>Fermer</button>
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
    {results?.length ? <ul className="reserve-results">{results.map(album => <li key={album.deezer_id}>
      {album.cover && <Image src={album.cover} alt="" width={52} height={52} />}
      <div className="reserve-result__identity"><strong>{album.title}</strong><span>{album.artist}{album.release_year ? ` · ${album.release_year}` : ""}</span></div>
      <button className="button" type="button" disabled={disabled} onClick={() => void onAdd({
        deezerId: album.deezer_id, link: mode === "link" && platform === "spotify" ? link : "",
      }, onClose)}>Choisir cette édition</button>
    </li>)}</ul> : results && <p role="status">Aucune édition trouvée.</p>}
    {mode !== "manual" && (error || results) && <button className="reserve-control" type="button" disabled={disabled} onClick={() => {
      setMode("manual"); setResults(null); setError("");
    }}>Ajouter à la main</button>}
  </section>;
}
