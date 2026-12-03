"use client";

/* eslint-disable @next/next/no-img-element -- Deezer supplies the cover URLs; images are not rehosted. */
import { useEffect, useRef, useState } from "react";
import { durationLabel, formatJukeboxDate, type JukeboxEntry, type JukeboxTrack } from "@/lib/jukebox";

export async function jukeboxRequest<T>(params = "", body?: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/jukebox" + params, body ? {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body), signal, cache:"no-store",
  } : {signal,cache:"no-store"});
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? "Le Jukebox est momentanément indisponible.");
  return data as T;
}

export function JukeboxProposal({ entry, nextSlot, admin, onClose, onSaved, onPreview, previewTitle }: {
  entry?: JukeboxEntry; nextSlot: string | null; admin: boolean;
  onClose: () => void; onSaved: () => Promise<void>;
  onPreview?: (track: JukeboxTrack) => void;
  previewTitle?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const selection = useRef<AbortController | null>(null);
  const [query,setQuery] = useState("");
  const [hits,setHits] = useState<JukeboxTrack[]>([]);
  const [selected,setSelected] = useState<JukeboxTrack | null>(entry?.track ?? null);
  const [note,setNote] = useState(entry?.note ?? "");
  const [reason,setReason] = useState("");
  const [message,setMessage] = useState("");
  const [searching,setSearching] = useState(false);
  const [busy,setBusy] = useState(false);
  const [retry,setRetry] = useState(0);
  const catalogue = onPreview ? "?test=1" : "";
  const title = onPreview ? previewTitle ?? "Choisir un morceau à tester" : entry ? "Modifier la proposition" : "Proposer un morceau";
  const target = entry?.slot ?? nextSlot;
  const needsReason = admin && Boolean(entry && !entry.own);

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => {
      selection.current?.abort();
      if (modal?.open) modal.close();
    };
  },[]);
  useEffect(() => {
    if (query.trim().length < 3) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const { results } = await jukeboxRequest<{ results:JukeboxTrack[] }>(catalogue, {action:"search",query},controller.signal);
        if (!controller.signal.aborted) {
          if (onPreview && /^https?:/i.test(query.trim()) && results[0]) {
            onPreview(results[0]);
            return;
          }
          setHits(results);
          setMessage(results.length ? "" : "Aucun morceau correspondant.");
        }
      } catch (reason) {
        if (!controller.signal.aborted) setMessage(reason instanceof Error ? reason.message : "Deezer est indisponible.");
      } finally { if (!controller.signal.aborted) setSearching(false); }
    },450);
    return () => { controller.abort(); window.clearTimeout(timer); };
  },[catalogue,onPreview,query,retry]);

  const choose = async (choice: JukeboxTrack) => {
    if (busy) return;
    setBusy(true);setMessage("");
    const controller = new AbortController();
    selection.current = controller;
    try {
      const { track } = await jukeboxRequest<{ track:JukeboxTrack }>(catalogue,{action:"resolve",trackId:choice.id},controller.signal);
      if (controller.signal.aborted) return;
      if (onPreview) onPreview(track);
      else setSelected(track);
    } catch (reason) {
      if (!controller.signal.aborted) setMessage(reason instanceof Error ? reason.message : "Deezer est indisponible.");
    } finally { if (!controller.signal.aborted) setBusy(false); }
  };

  const save = async () => {
    if (onPreview || !selected || !target || busy) return;
    setBusy(true);setMessage("");
    try {
      const action = entry ? (selected.id === entry.track?.id ? "note" : "replace") : "reserve";
      await jukeboxRequest("", {action,id:entry?.id,trackId:selected.id,note,slot:target,reason});
      await onSaved();
      onClose();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Ta proposition n’a pas pu être enregistrée.");
      await onSaved();
    } finally { setBusy(false); }
  };

  return <dialog ref={dialog} className="next-draw-dialog jb-dialog" aria-labelledby="jb-proposal-title"
    onCancel={event => {event.preventDefault(); if (!busy || onPreview) onClose();}}>
    <header className="jb-dialog__heading">
      <h2 id="jb-proposal-title">{title}</h2>
      <button type="button" className="button button--dark" disabled={busy && !onPreview} onClick={onClose}>Fermer</button>
    </header>
    {!onPreview && <p>{target ? `Créneau du ${formatJukeboxDate(target)}` : "La programmation a changé. Aucun créneau n’est disponible."}</p>}
    <label>Rechercher un morceau ou coller son lien Deezer
      <input type="search" autoComplete="off" maxLength={180} value={query} disabled={busy}
        onChange={event => {setQuery(event.target.value); setHits([]); setMessage(""); setSearching(false);}} />
    </label>
    {searching && <p role="status">Recherche Deezer…</p>}
    {hits.length > 0 && <ul className="jb-results">
      {hits.map(item => <li key={item.id}><button type="button" disabled={busy}
        aria-pressed={selected?.id === item.id} onClick={() => void choose(item)}>
        {item.cover && <img src={item.cover} alt="" width={42} height={42} />}
        <span><b>{item.title}</b><small>{[item.artist,item.album,durationLabel(item.duration)].filter(Boolean).join(" · ")}</small></span>
      </button></li>)}
    </ul>}
    {selected && <div className="jb-selected">
      {selected.cover && <img src={selected.cover} alt="" width={64} height={64} />}
      <p><b>{selected.title}</b><br />{[selected.artist,selected.album,durationLabel(selected.duration)].filter(Boolean).join(" · ")}</p>
    </div>}
    {!onPreview && <form onSubmit={event => {event.preventDefault();void save();}}>
      <label>Pourquoi ce morceau ? <span>Facultatif</span>
        <textarea value={note} maxLength={600} rows={3} onChange={event=>setNote(event.target.value)} />
      </label>
      {needsReason && <label>Motif de la modification<input required maxLength={500} value={reason} onChange={event=>setReason(event.target.value)} /></label>}
      <button type="submit" className="button" disabled={busy || !selected || !target}>
        {busy ? "Chargement…" : entry ? "Enregistrer" : "Confirmer la réservation"}
      </button>
    </form>}
    {message && <p role="status">{message}</p>}
    {message && query.trim().length>=3 && !searching && <button className="button button--dark" type="button" disabled={busy}
      onClick={()=>setRetry(current=>current+1)}>Réessayer la recherche</button>}
  </dialog>;
}
