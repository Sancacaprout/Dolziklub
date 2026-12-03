"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { drawAnswerLabel, drawVoteLabels, drawVoteTypes, type DrawOffer, type DrawVote, type DrawVotes, type DrawVoteType } from "@/lib/draw-participation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

function VoteCard({ kind, vote, disabled, onAnswer }: {
  kind: DrawVoteType;
  vote: DrawVote;
  disabled: boolean;
  onAnswer: (answer: boolean) => void;
}) {
  return (
    <article className="next-draw-card" data-draw-type={kind}>
      <div className="next-draw-card__heading">
        <div>
          <Image src={kind === "standard" ? "/notifications/nouveau_tirage_disponible.png" : "/notifications/nouvel_album_global_a_ecouter.png"}
            alt="" width={32} height={32} />
          <h3>{drawVoteLabels[kind]}</h3>
        </div>
        <span className="next-draw-card__answer">Ma réponse · {drawAnswerLabel(vote.answer)}</span>
      </div>
      <div className="next-draw-actions" role="group" aria-label={`Participation au tirage ${drawVoteLabels[kind]}`}>
        <button type="button" aria-pressed={vote.answer === true} disabled={disabled} onClick={() => onAnswer(true)}>
          {vote.answer === true && <span aria-hidden="true">✓ </span>}Oui, je participe
        </button>
        <button type="button" aria-pressed={vote.answer === false} disabled={disabled} onClick={() => onAnswer(false)}>
          {vote.answer === false && <span aria-hidden="true">✓ </span>}Non, je passe
        </button>
      </div>
    </article>
  );
}

export function NextDrawParticipation({ offer, onDismiss, refreshKey, showCards }: {
  offer: DrawOffer | null;
  onDismiss: () => void;
  refreshKey: string;
  showCards: boolean;
}) {
  const [votes, setVotes] = useState<DrawVotes | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const request = useRef(0);
  const submitting = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!showCards && !offer) return;
    let active = true;
    const token = ++request.current;
    void (async () => {
      try {
        const { data, error } = await getSupabaseBrowserClient().rpc("my_next_draw_responses");
        if (!active || token !== request.current) return;
        if (error || !data?.standard || !data.global) throw error ?? new Error();
        setVotes(data as DrawVotes);
      } catch {
        if (active && token === request.current) setMessage("La participation est momentanément indisponible.");
      }
    })();
    return () => { active = false; };
  }, [offer, refresh, refreshKey, showCards]);

  const unanswered = votes && offer ? drawVoteTypes.filter(kind =>
    offer[kind] === votes[kind].edition && votes[kind].answer === null,
  ) : [];
  const firstOffer = unanswered[0];
  useEffect(() => {
    const modal = dialog.current;
    if (!firstOffer) {
      if (modal?.open) modal.close();
      return;
    }
    if (modal && !modal.open) modal.showModal();
    else modal?.querySelector<HTMLElement>(".next-draw-card button")?.focus();
  }, [firstOffer]);

  const respond = async (kind: DrawVoteType, vote: DrawVote, answer: boolean) => {
    if (submitting.current || vote.answer === answer) return;
    submitting.current = true;
    ++request.current;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await getSupabaseBrowserClient().rpc("my_next_draw_responses", {
        p_draw_type: kind, p_edition: vote.edition, p_answer: answer,
      });
      if (error || !data?.standard || !data.global) {
        setMessage(error?.message ?? "Ta réponse n’a pas pu être enregistrée. Réessaie.");
        setRefresh(current => current + 1);
        return;
      }
      ++request.current;
      setVotes(data as DrawVotes);
      setMessage("Réponse enregistrée.");
    } catch { setMessage("Ta réponse n’a pas pu être enregistrée. Réessaie."); }
    finally { submitting.current = false; setBusy(false); }
  };

  const cards = (kinds: readonly DrawVoteType[]) => votes && kinds.map(kind => (
    <VoteCard key={kind} kind={kind} vote={votes[kind]} disabled={busy}
      onAnswer={answer => void respond(kind, votes[kind], answer)} />
  ));

  return <>
    {showCards && <section className="next-draw-section" aria-labelledby="next-draw-title">
      <h2 id="next-draw-title">Tes prochains tirages</h2>
      {votes ? <div className="next-draw-grid">{cards(drawVoteTypes)}</div>
        : !message && <p>Chargement des réponses…</p>}
      <p className="next-draw-feedback" role="status">{message}</p>
      {!votes && message && <button type="button" className="text-link" onClick={() => setRefresh(current => current + 1)}>Réessayer</button>}
    </section>}
    <dialog ref={dialog} className="next-draw-dialog" aria-labelledby="next-draw-question" onClose={onDismiss}>
      <h2 id="next-draw-question">Tu veux participer aux prochains tirages ?</h2>
      <div className="next-draw-grid">{cards(unanswered)}</div>
      <p className="next-draw-feedback" role="status">{message}</p>
      <button type="button" className="text-link" onClick={() => dialog.current?.close()}>Répondre plus tard</button>
    </dialog>
  </>;
}
