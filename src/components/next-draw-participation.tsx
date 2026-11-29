"use client";

import { useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Response = { edition: number | null; answer: boolean | null };

export function NextDrawParticipation({ offer, onDismiss, refreshKey }: {
  offer: number | null;
  onDismiss: () => void;
  refreshKey: string;
}) {
  const [state,setState] = useState<Response | null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data,error } = await getSupabaseBrowserClient().rpc("my_next_classic_response");
      if (!active) return;
      if (error) setMessage("La participation est momentanément indisponible.");
      else { setState(data as Response); setMessage(""); }
    })();
    return () => { active=false; };
  },[refreshKey]);

  useEffect(() => {
    if (offer !== null && !dialog.current?.open) dialog.current?.showModal();
  },[offer]);

  const respond = async (edition: number, answer: boolean) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { data,error } = await getSupabaseBrowserClient().rpc("my_next_classic_response",{p_edition:edition,p_answer:answer});
      if (error) { setMessage(error.message); return; }
      setState(data as Response);
      dialog.current?.close();
    } catch { setMessage("Ta réponse n’a pas pu être enregistrée. Réessaie."); }
    finally { setBusy(false); }
  };

  const buttons = (edition: number) => <div className="next-draw-actions">
    <button type="button" className="sheet-entry-action" disabled={busy} onClick={()=>void respond(edition,true)}>Oui</button>
    <button type="button" className="sheet-entry-action" disabled={busy} onClick={()=>void respond(edition,false)}>Non</button>
  </div>;
  return <>
    <section className="next-draw-card" aria-labelledby="next-draw-title">
      <h3 id="next-draw-title">Prochain tirage classique</h3>
      {state?.edition != null ? <>
        <p>Ma réponse · <strong>{state.answer === true ? "Oui" : state.answer === false ? "Non" : "En attente"}</strong></p>
        {buttons(state.edition)}
      </> : <p>{state ? "La composition du prochain tirage est verrouillée." : "Chargement des réponses…"}</p>}
      {message && <p role="status">{message}</p>}
    </section>
    <dialog ref={dialog} className="next-draw-dialog" aria-labelledby="next-draw-question" onClose={onDismiss}>
      <h2 id="next-draw-question">Tu veux participer au prochain tirage ?</h2>
      {offer !== null && buttons(offer)}
      {message && <p role="status">{message}</p>}
      <button type="button" className="text-link" onClick={()=>dialog.current?.close()}>Répondre plus tard</button>
    </dialog>
  </>;
}
