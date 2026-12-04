"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { drawParticipationLabels, drawVoteTypes, type DrawOffer, type DrawParticipation } from "@/lib/draw-participation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

function VoteCard({ vote, disabled, onAnswer }: {
  vote: DrawParticipation;
  disabled: boolean;
  onAnswer: (answer: boolean) => void;
}) {
  const standard=vote.editions.standard!==null;
  const global=vote.editions.global!==null;

  return <article className="next-draw-card">
    <div className="next-draw-card__heading">
      <div>
        <Image src="/notifications/nouveau_tirage_disponible.png" alt="" width={32} height={32} />
        <h3>Participes-tu au prochain tirage ?</h3>
      </div>
      <span className="next-draw-card__answer" data-state={vote.state}>Ma réponse · {drawParticipationLabels[vote.state]}</span>
    </div>
    <p className="next-draw-card__detail">
      {standard && global
        ? "Ton choix vaut pour le prochain tirage classique et le prochain tirage global."
        : standard ? "Le tirage global a été créé. Ton choix s’applique au tirage classique restant."
          : "Le tirage classique a été créé. Ton choix s’applique au tirage global restant."}
    </p>
    {vote.state==="confirm" && <p className="next-draw-card__detail">
      Confirme ton choix commun. Une réponse antérieure donnée pour un seul type reste valable pour ce type.
    </p>}
    <div className="next-draw-actions next-draw-actions--common" role="group" aria-label="Participation au prochain tirage">
      <button type="button" aria-pressed={vote.answer === true} disabled={disabled} onClick={() => onAnswer(true)}>
        {vote.answer === true && <span aria-hidden="true">✓ </span>}Oui, je participe
      </button>
      <button type="button" aria-pressed={vote.answer === false} disabled={disabled} onClick={() => onAnswer(false)}>
        {vote.answer === false && <span aria-hidden="true">✓ </span>}Non, je passe
      </button>
    </div>
  </article>;
}

export function NextDrawParticipation({ offer, onDismiss, refreshKey, showCards, readOnly = false }: {
  offer: DrawOffer | null;
  onDismiss: () => void;
  refreshKey: string;
  showCards: boolean;
  readOnly?: boolean;
}) {
  const [vote,setVote]=useState<DrawParticipation | null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [refresh,setRefresh]=useState(0);
  const request=useRef(0);
  const submitting=useRef(false);
  const dialog=useRef<HTMLDialogElement>(null);

  useEffect(()=>{
    if (!showCards && !offer) return;
    let active=true;
    const token=++request.current;
    void (async()=>{
      try {
        const { data,error }=await getSupabaseBrowserClient().rpc("my_next_draw_participation");
        if (!active || token!==request.current) return;
        if (error || !data?.cycle) throw error ?? new Error();
        setVote(data as DrawParticipation);
      } catch {
        if (active && token===request.current) setMessage("La participation est momentanément indisponible.");
      }
    })();
    return ()=>{active=false;};
  },[offer,refresh,refreshKey,showCards]);

  const pendingOffer=Boolean(vote && offer && (vote.state==="waiting" || vote.state==="confirm")
    && drawVoteTypes.some(kind=>typeof offer[kind]==="number" && offer[kind]===vote.editions[kind]));
  useEffect(()=>{
    const modal=dialog.current;
    if (pendingOffer && modal && !modal.open) modal.showModal();
    if (!pendingOffer && modal?.open) modal.close();
  },[pendingOffer]);

  const respond=async(answer:boolean)=>{
    if (readOnly || !vote || submitting.current || vote.answer===answer) return;
    submitting.current=true;
    ++request.current;
    setBusy(true);
    setMessage("");
    try {
      const { data,error }=await getSupabaseBrowserClient().rpc("my_next_draw_participation",{p_cycle:vote.cycle,p_answer:answer});
      if (error || !data?.cycle) {
        setMessage(error?.message ?? "Ta réponse n’a pas pu être enregistrée. Réessaie.");
        setRefresh(current=>current+1);
        return;
      }
      ++request.current;
      setVote(data as DrawParticipation);
      setMessage("Réponse enregistrée.");
    } catch { setMessage("Ta réponse n’a pas pu être enregistrée. Réessaie."); }
    finally { submitting.current=false; setBusy(false); }
  };

  const card=vote && <VoteCard vote={vote} disabled={busy || readOnly} onAnswer={answer=>void respond(answer)} />;
  return <>
    {showCards && <section className="next-draw-section" aria-labelledby="next-draw-title">
      <h2 id="next-draw-title">Tes prochains tirages</h2>
      {card ?? (!message && <p>Chargement de ta réponse…</p>)}
      <p className="next-draw-feedback" role="status">{message}</p>
      {!vote && message && <button type="button" className="text-link" onClick={()=>setRefresh(current=>current+1)}>Réessayer</button>}
    </section>}
    <dialog ref={dialog} className="next-draw-dialog" aria-label="Participation au prochain tirage" onClose={onDismiss}>
      {card}
      <p className="next-draw-feedback" role="status">{message}</p>
      <button type="button" className="text-link" onClick={()=>dialog.current?.close()}>Répondre plus tard</button>
    </dialog>
  </>;
}
