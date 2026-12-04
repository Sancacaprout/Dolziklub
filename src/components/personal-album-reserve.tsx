"use client";

import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { jukeboxTheme } from "@/lib/jukebox-appearance";
import { moveReserveEntry, priorities, type ReserveEntry } from "@/lib/personal-album-reserve";
import { reserveRequest, ReserveRequestError } from "@/lib/personal-album-reserve-client";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { ReserveAddForm } from "./reserve-add-form";

const labels = {
  present: "Déjà dans le DOL",
  proposed: "Déjà proposé par toi",
  new: "Pas encore dans le DOL",
  unknown: "Correspondance incertaine",
} as const;
const filters = { all: "Tous", present: "Déjà dans le DOL", new: "Pas encore dans le DOL" } as const;
type Filter = keyof typeof filters;
type State = "loading" | "ready" | "error" | "guest" | "restricted";

export function PersonalAlbumReserve() {
  const [entries, setEntries] = useState<ReserveEntry[]>([]);
  const [state, setState] = useState<State>("loading");
  const [filter, setFilter] = useState<Filter>("all");
  const [addOpen, setAddOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const operation = useRef<AbortController | null>(null);
  const loading = useRef<AbortController | null>(null);
  const visible = entries.filter(entry => filter === "all" ||
    (filter === "present" ? entry.status === "present" || entry.status === "proposed" : entry.status === "new"));

  const applyError = useCallback((failure: unknown) => {
    if (failure instanceof ReserveRequestError && (failure.status === 401 || failure.status === 403)) {
      setEntries([]);
      setAddOpen(false);
      setPicked(null);
      setState(failure.status === 401 ? "guest" : "restricted");
    }
    setError(failure instanceof Error ? failure.message : "La réserve est momentanément indisponible.");
  }, []);

  const load = useCallback(async () => {
    loading.current?.abort();
    const controller = new AbortController();
    loading.current = controller;
    setState("loading");
    setError("");
    try {
      const result = await reserveRequest<{ entries: ReserveEntry[] }>(undefined, controller.signal);
      if (controller.signal.aborted) return;
      setEntries(result.entries);
      setState("ready");
    } catch (failure) {
      if (controller.signal.aborted) return;
      setState("error");
      applyError(failure);
    }
  }, [applyError]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void load(), 0);
    const client = isSupabaseConfigured() ? getSupabaseBrowserClient() : null;
    let previousUser: string | null = null;
    const subscription = client?.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      if (event === "INITIAL_SESSION") previousUser = session?.user.id ?? null;
      if (event === "SIGNED_OUT") {
        previousUser = null;
        loading.current?.abort();
        operation.current?.abort();
        setEntries([]);
        setAddOpen(false);
        setNotice("");
        setPicked(null);
        setState("guest");
      }
      if (event === "SIGNED_IN" && session && session.user.id !== previousUser) {
        previousUser = session.user.id;
        operation.current?.abort();
        setEntries([]);
        setAddOpen(false);
        setNotice("");
        setPicked(null);
        void load();
      }
    });
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) void load(); };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearTimeout(initialLoad);
      loading.current?.abort();
      operation.current?.abort();
      subscription?.data.subscription.unsubscribe();
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [load]);

  async function mutate<T>(input: Record<string, unknown>, apply: (result: T) => void, rollback?: () => void) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await reserveRequest<T>(input, controller.signal);
      if (!controller.signal.aborted) apply(result);
    } catch (failure) {
      if (controller.signal.aborted) return;
      rollback?.();
      applyError(failure);
    } finally {
      if (operation.current === controller) operation.current = null;
      setPending(false);
    }
  }

  function reorder(from: string, to: string) {
    if (filter !== "all" || operation.current) return;
    const ordered = moveReserveEntry(entries, from, to);
    if (ordered === entries) return;
    setEntries(ordered);
    void mutate({ action: "reorder", before: entries.map(entry => entry.id), after: ordered.map(entry => entry.id) },
      () => setNotice("Ordre enregistré."), () => setEntries(entries));
  }

  function choose() {
    if (!visible.length) {
      setNotice("Aucun album à tirer au hasard dans cette vue.");
      return;
    }
    const selected = visible[Math.floor(Math.random() * visible.length)];
    setPicked(selected.id);
    setNotice(`Album tiré au hasard. ${selected.title}, ${selected.artist}.`);
    document.getElementById(`reserve-${selected.id}`)?.focus();
  }

  if (state === "loading") return <p role="status">Chargement de ta réserve…</p>;
  if (state === "guest") return <p><Link className="button" href="/connexion">Se connecter</Link> pour accéder à ta réserve.</p>;
  if (state === "restricted") return <p role="status">La réserve privée est inaccessible dans cette session.</p>;
  if (state === "error") return <div><p role="alert">{error}</p><button className="button" onClick={() => void load()}>Réessayer</button></div>;

  const canReorder = filter === "all" && !pending && entries.length > 1;
  return <>
    <div className="reserve-tools">
      <button className="button" type="button" disabled={pending} aria-expanded={addOpen} onClick={() => {setError(""); setAddOpen(!addOpen);}}>Ajouter un album</button>
      <label>Afficher <select className="reserve-control" value={filter} disabled={pending}
        onChange={event => { setFilter(event.target.value as Filter); setPicked(null); setNotice(""); }}>
        {Object.entries(filters).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <button className="reserve-control" type="button" onClick={choose}>Choisir un album au hasard</button>
    </div>
    {filter !== "all" && <p className="reserve-message">Affiche tous les albums pour modifier leur ordre. Les correspondances incertaines sont visibles dans « Tous ».</p>}
    {error && <div className="reserve-message" role="alert">
      {error}{" "}<button className="reserve-control" type="button" onClick={() => void load()}>Actualiser la réserve</button>
    </div>}
    <div className="reserve-message" role="status">{notice}</div>
    {addOpen && <ReserveAddForm busy={pending} onClose={() => setAddOpen(false)} onAdd={(input, done) =>
      mutate<{ entry: ReserveEntry }>({ action: "add", ...input }, ({ entry }) => {
        setEntries(previous => [...previous, entry]);
        setFilter("all");
        setNotice(`${entry.title} a été ajouté à ta réserve.`);
        done(entry);
      })} />}
    {!visible.length ? <p>{entries.length ? "Aucun album ne correspond à ce filtre." : "Ta réserve est vide."}</p> :
      <ul className="reserve-grid" aria-label="Albums dans ta réserve">
        {visible.map((entry, index) => <li className="reserve-card" key={entry.id}
          data-picked={picked === entry.id} data-drop={dropTarget === entry.id}
          onDragOver={event => { if (canReorder && dragging && dragging !== entry.id) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDropTarget(entry.id); } }}
          onDrop={event => { if (dragging) { event.preventDefault(); reorder(dragging, entry.id); } setDragging(null); setDropTarget(null); }}>
          <ReserveCard entry={entry} busy={pending}
            moveUp={canReorder && index > 0 ? () => reorder(entry.id, visible[index - 1].id) : undefined}
            moveDown={canReorder && index + 1 < visible.length ? () => reorder(entry.id, visible[index + 1].id) : undefined}
            onDrag={canReorder ? () => setDragging(entry.id) : undefined}
            onDragEnd={() => { setDragging(null); setDropTarget(null); }}
            onEdit={(priority, note, done) => void mutate({ action: "edit", id: entry.id, priority, note }, () => {
              setEntries(previous => previous.map(item => item.id === entry.id ? { ...item, priority, note } : item));
              setNotice("Modifications enregistrées.");
              done();
            })}
            onRemove={() => void mutate({ action: "remove", id: entry.id }, () => {
              setEntries(previous => previous.filter(item => item.id !== entry.id));
              setNotice("Album retiré de ta réserve.");
            })} />
        </li>)}
      </ul>}
  </>;
}

function ReserveCard({ entry, busy, moveUp, moveDown, onDrag, onDragEnd, onEdit, onRemove }: {
  entry: ReserveEntry;
  busy: boolean;
  moveUp?: () => void;
  moveDown?: () => void;
  onDrag?: () => void;
  onDragEnd: () => void;
  onEdit: (priority: ReserveEntry["priority"], note: string, done: () => void) => void;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [priority, setPriority] = useState(entry.priority);
  const [note, setNote] = useState(entry.note);
  const theme = jukeboxTheme(entry.palette);
  const style = theme ? {
    "--reserve-cover": theme.surface, "--reserve-cover-ink": theme.text,
    "--reserve-label": theme.accent, "--reserve-label-ink": theme.onAccent,
  } as CSSProperties : undefined;
  return <>
    <div className="reserve-card__cover" style={style}>
      {entry.cover ? <Image src={entry.cover} alt="" fill sizes="(max-width: 520px) 90vw, 260px" />
        : <span aria-label="Pochette indisponible">DOL ZIKLUB</span>}
    </div>
    <div className="reserve-card__body">
      <h2 id={`reserve-${entry.id}`} tabIndex={-1}>{entry.title}</h2>
      <p>{entry.artist}{entry.release_year ? ` · ${entry.release_year}` : ""}</p>
      <span className="reserve-card__status" style={style}>{labels[entry.status]}</span>
      <p>Priorité {priorities[entry.priority].toLowerCase()}</p>
      {entry.note && !editing && <p className="reserve-card__note">{entry.note}</p>}
      {(entry.deezer_id || entry.spotify_id) && <div className="reserve-card__links">
        {entry.deezer_id && <a href={`https://www.deezer.com/album/${entry.deezer_id}`} target="_blank" rel="noreferrer">Deezer ↗</a>}
        {entry.spotify_id && <a href={`https://open.spotify.com/album/${entry.spotify_id}`} target="_blank" rel="noreferrer">Spotify ↗</a>}
      </div>}
      {editing ? <form onSubmit={event => { event.preventDefault(); onEdit(priority, note, () => setEditing(false)); }}>
        <label>Priorité<select className="reserve-control" value={priority} disabled={busy}
          onChange={event => setPriority(event.target.value as ReserveEntry["priority"])}>
          {Object.entries(priorities).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Note personnelle<textarea className="reserve-control" maxLength={4000} value={note} disabled={busy} onChange={event => setNote(event.target.value)} /></label>
        <div className="reserve-card__actions"><button type="submit" className="button" disabled={busy}>Enregistrer</button>
          <button type="button" className="reserve-control" disabled={busy} onClick={() => setEditing(false)}>Annuler</button></div>
      </form> : <div className="reserve-card__actions">
        <button type="button" className="reserve-control" disabled={busy} onClick={() => { setPriority(entry.priority); setNote(entry.note); setEditing(true); setRemoving(false); }}>Modifier</button>
        <button type="button" className="reserve-control" disabled={!moveUp} onClick={moveUp} aria-label={`Monter ${entry.title}`}>↑</button>
        <button type="button" className="reserve-control" disabled={!moveDown} onClick={moveDown} aria-label={`Descendre ${entry.title}`}>↓</button>
        {onDrag && <span className="reserve-control reserve-card__grip" aria-hidden="true" draggable onDragStart={event => {
          event.dataTransfer.setData("text/plain", "album"); event.dataTransfer.effectAllowed = "move"; onDrag();
        }} onDragEnd={onDragEnd}>⠿</span>}
        <button type="button" className="reserve-control" disabled={busy} onClick={() => setRemoving(!removing)} aria-expanded={removing}>Retirer</button>
      </div>}
      {removing && <div className="reserve-card__confirm">
        <p>Retirer cet album de ta réserve ?</p>
        <div className="reserve-card__actions"><button className="button" type="button" disabled={busy} onClick={onRemove}>Confirmer</button>
          <button className="reserve-control" type="button" disabled={busy} onClick={() => setRemoving(false)}>Annuler</button></div>
      </div>}
    </div>
  </>;
}
