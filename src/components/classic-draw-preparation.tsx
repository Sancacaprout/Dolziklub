"use client";

import { useEffect, useState } from "react";
import type { DrawVoteType, GlobalDrawSelection } from "@/lib/draw-participation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Roster = { edition: number; canCreate: boolean; members: { username: string; name: string; answer: boolean | null }[] };
type Pair = { proposer: string; listener: string; repeats: number };
type Plan = { pairs: Pair[]; history: number };

export function DrawPreparation({ drawType, refreshKey, onCreated, onGlobalCreate }: {
  drawType: DrawVoteType;
  refreshKey: string;
  onCreated: (draw: number) => Promise<void>;
  onGlobalCreate: (selection: GlobalDrawSelection) => void;
}) {
  const [roster,setRoster] = useState<Roster | null>(null);
  const [selection,setSelection] = useState<string[] | null>(null);
  const [overrides,setOverrides] = useState<string[]>([]);
  const [preview,setPreview] = useState<(Plan & { seed: number }) | null>(null);
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState("");

  useEffect(()=>{
    let active=true;
    void (async () => {
      try {
        const { data, error } = await getSupabaseBrowserClient().rpc("admin_next_draw_roster", { p_draw_type: drawType });
        if (!active) return;
        if (error || !data) throw error ?? new Error();
        setRoster(data as Roster); setSelection(null); setOverrides([]); setPreview(null); setStatus("");
      } catch {
        if (active) { setRoster(null); setStatus("Les réponses ne sont pas disponibles. Recharge la page pour réessayer."); }
      }
    })();
    return ()=>{ active=false; };
  },[drawType,refreshKey]);

  if (!roster) return <p role="status">{status || "Chargement des réponses…"}</p>;
  const members = roster.members;
  const names = new Map(members.map(member=>[member.username,member.name]));
  const picked = selection ?? members.filter(member=>member.answer===true).map(member=>member.username);
  const count = (answer:boolean|null) => members.filter(member=>member.answer===answer).length;
  const previewDraw = async () => {
    setBusy(true);setStatus("");
    try {
      const seed = (preview?.seed ?? -1)+1;
      const { data,error } = await getSupabaseBrowserClient().rpc("admin_preview_classic_draw",{p_edition:roster.edition,p_people:picked,p_seed:seed});
      if (error) {setPreview(null);setStatus(error.message);}
      else setPreview({...data as Plan,seed});
    } catch {setStatus("L’aperçu n’a pas pu être chargé.");}
    finally {setBusy(false);}
  };
  const create = async () => {
    if (!preview) return;
    setBusy(true);setStatus("");
    try {
      const { data,error } = await getSupabaseBrowserClient().rpc("admin_create_next_classic_draw",{
        p_edition:roster.edition,p_people:picked,p_seed:preview.seed,p_pairs:preview.pairs,
        p_overrides:overrides,
      });
      if (error) {setStatus(error.message);return;}
      setRoster({...roster,canCreate:false});
      await onCreated(data as number);
    } catch {setStatus("La création n’a pas pu être confirmée. Recharge les tirages.");}
    finally {setBusy(false);}
  };

  return <div className="classic-draw-setup">
    <p>{count(true)} Oui · {count(false)} Non · {count(null)} En attente</p>
    <div className="draw-participants">{members.map(member=><label className={`draw-participant${picked.includes(member.username)?" is-selected":""}`} key={member.username}>
      <input type="checkbox" checked={picked.includes(member.username)} disabled={busy || !roster.canCreate} onChange={event=>{
        if (event.target.checked && member.answer===false && !window.confirm(`${member.name} a répondu Non. Confirmer son ajout au tirage ?`)) return;
        setSelection(event.target.checked?[...picked,member.username]:picked.filter(value=>value!==member.username));
        if (member.answer===false) setOverrides(event.target.checked?[...overrides,member.username]:overrides.filter(value=>value!==member.username));
        setPreview(null);setStatus("");
      }} />
      <span>{member.name}<small>{member.answer===true?"Oui":member.answer===false?"Non":"En attente"}</small></span>
    </label>)}</div>
    <p>{picked.length} participant(s) sélectionné(s). Deux sont nécessaires.</p>
    {!roster.canCreate ? <p>Un tirage classique est déjà en préparation. Retrouve-le ci-dessous.</p> :
    drawType === "global" ? <>
      <div className="global-draw-proposer global-draw-proposer--random"><span>Le proposeur est choisi par la roue.</span><strong>Une personne sera tirée au sort parmi les participants.</strong></div>
      <button type="button" className="button" disabled={picked.length < 2}
        onClick={() => onGlobalCreate({ edition: roster.edition, participants: picked, overrides })}>Créer l’écoute globale</button>
    </> : <div className="next-draw-actions">
      <button type="button" className="button" disabled={busy || picked.length<2} onClick={()=>void previewDraw()}>{preview?"Régénérer les duos":"Voir les attributions"}</button>
      {preview && <button type="button" className="button" disabled={busy} onClick={()=>void create()}>Confirmer et créer le brouillon</button>}
    </div>}
    {preview && roster.canCreate && <div>
      <h4>{preview.pairs.filter(pair=>!pair.repeats).length} nouveaux duos sur {preview.pairs.length}</h4>
      <p>{preview.history ? "Calcul fondé sur les tirages classiques et les archives identifiables." : "Aucun duo historique identifiable pour cette sélection."}</p>
      <ul>{preview.pairs.map(pair=><li key={pair.proposer}>{names.get(pair.proposer)} → {names.get(pair.listener)} · {pair.repeats ? `Déjà rencontré ${pair.repeats} fois` : "Nouveau duo"}</li>)}</ul>
    </div>}
    {status && <p role="status">{status}</p>}
  </div>;
}
