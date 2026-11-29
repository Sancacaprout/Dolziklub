"use client";

import { useCallback, useEffect, useState } from "react";
import { emailKeys, emailTypes, type EmailType } from "@/lib/club-email/catalog";

const endpoint = "/api/admin/club-email";
const historyStates: Record<string,string> = {
  pending:"En attente",processing:"En cours",accepted:"Accepté par Brevo",temporary:"Échec temporaire",
  failed:"Échec définitif",cancelled:"Annulé",uncertain:"Résultat incertain",
};
const memberStates: Record<string,string> = { verified:"Vérifiée",pending:"En attente",missing:"Non renseignée",withdrawn:"Retirée",suspended:"À corriger" };
const localDate = new Intl.DateTimeFormat("fr-FR",{ dateStyle:"short",timeStyle:"short",timeZone:"Europe/Paris" });
type Release = { id:string; title:string };
type AdminData = {
  configured:boolean; enabled:boolean; lateDays:number; attempts:number; acceptedToday:number; pendingCount:number; limit:number;
  cronStarted:string|null; cronFinished:string|null; cronResult:string|null;
  members:{name:string; address:string|null; state:string}[];
  history:{type:EmailType|"test"; state:string; attempts:number; createdAt:string; code:number|null}[];
  updates:Release[];
};

async function emailAdminRequest(path: string, data?: Record<string,unknown>) {
  const response = await fetch(endpoint+path,data?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:undefined);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function AdminClubEmail() {
  const [data,setData] = useState<AdminData|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [enabled,setEnabled] = useState(false);
  const [lateDays,setLateDays] = useState(3);
  const [filter,setFilter] = useState("");
  const [type,setType] = useState<EmailType>("draw");
  const [preview,setPreview] = useState("");
  const [release,setRelease] = useState("");
  const [releasePreview,setReleasePreview] = useState<{title:string;recipientCount:number}|null>(null);
  const [confirmed,setConfirmed] = useState(false);

  const refresh = useCallback(async (status:string) => {
    const state = await emailAdminRequest(status?`?status=${encodeURIComponent(status)}`:"") as AdminData;
    setData(state);setEnabled(state.enabled);setLateDays(state.lateDays);
  },[]);
  useEffect(()=>{
    const timer = window.setTimeout(()=>void refresh(filter).catch(()=>setError("Les diagnostics e-mail sont indisponibles.")),0);
    return ()=>window.clearTimeout(timer);
  },[filter,refresh]);

  const run = async (action:string,fields:Record<string,unknown>={}) => {
    if (busy) return;
    setBusy(true);setError("");
    try {
      const result = await emailAdminRequest("",{action,...fields});
      if (action==="release-preview") {setReleasePreview(result);setConfirmed(false);}
      else {
        if (action==="release-send") {setReleasePreview(null);setConfirmed(false);}
        await refresh(filter);
        setError(action==="configure"?"Réglages enregistrés.":`${result.queued ?? 0} envoi(s) ajouté(s) à la file.`);
      }
    } catch (caught) {setError(caught instanceof Error?caught.message:"Action indisponible.");}
    finally {setBusy(false);}
  };

  if (!data) return <section className="club-email-panel"><h2>Notifications du club</h2><p role="status">{error || "Chargement…"}</p></section>;
  const serviceReady=data.configured&&data.enabled;
  return <section className="club-email-panel" aria-labelledby="admin-club-email">
    <h2 id="admin-club-email">Notifications du club</h2>
    <p>{!data.configured?"Brevo ou les secrets de production ne sont pas configurés.":serviceReady?"Envois métier activés.":"Envois métier désactivés."}</p>
    <ul>
      <li>{data.members.filter(m=>m.state==="verified").length} vérifiée(s), {data.members.filter(m=>m.state==="missing").length} non renseignée(s), {data.members.filter(m=>m.state==="pending").length} en attente</li>
      <li>{data.attempts} / {data.limit} tentatives aujourd’hui, {data.acceptedToday} acceptée(s) par Brevo, {data.pendingCount} en file</li>
      <li>Dernier contrôle quotidien {data.cronStarted?localDate.format(new Date(data.cronStarted)):"non exécuté"} {data.cronResult?`(${data.cronResult})`:""}</li>
    </ul>
    <form className="club-email-inline" onSubmit={event=>{event.preventDefault();void run("configure",{enabled,lateDays});}}>
      <label><input type="checkbox" checked={enabled} disabled={!data.configured || busy} onChange={event=>setEnabled(event.target.checked)} /> Activer les e-mails métier</label>
      <label>Intervalle des rappels de retard (jours)<input type="number" min={3} max={30} required value={lateDays} onChange={event=>setLateDays(Number(event.target.value))} /></label>
      <button type="submit" disabled={busy}>Enregistrer</button>
    </form>
    <details><summary>Adresses des membres</summary><ul>{data.members.map((member,index)=><li key={index}>{member.name} · {memberStates[member.state]}{member.address?` · ${member.address}`:""}</li>)}</ul></details>
    <div className="club-email-inline">
      <label>Modèle de démonstration<select value={type} onChange={event=>{setType(event.target.value as EmailType);setPreview("");}}>{emailKeys.map(key=><option key={key} value={key}>{emailTypes[key][0]}</option>)}</select></label>
      <button type="button" disabled={busy} onClick={()=>void emailAdminRequest(`?preview=${type}`).then(result=>setPreview(result.htmlContent)).catch(()=>setError("Aperçu indisponible."))}>Prévisualiser</button>
      <button type="button" disabled={!data.configured||busy} onClick={()=>void run("test")}>Envoyer un test à mon adresse vérifiée</button>
      <button type="button" disabled={!serviceReady||busy} onClick={()=>void run("remind")}>Relancer les actions encore attendues</button>
    </div>
    {preview&&<iframe title="Aperçu du modèle avec des données de démonstration" className="club-email-preview" sandbox="" srcDoc={preview} />}
    <form className="club-email-inline" onSubmit={event=>{event.preventDefault();void run("release-preview",{id:release});}}>
      <label>Mise à jour publiée<select value={release} onChange={event=>{setRelease(event.target.value);setReleasePreview(null);setConfirmed(false);}}>
        <option value="">Choisir une mise à jour</option>{data.updates.map(item=><option value={item.id} key={item.id}>{item.title}</option>)}
      </select></label>
      <button type="submit" disabled={busy||!release}>Voir l’annonce et ses destinataires</button>
    </form>
    {releasePreview&&<div className="club-email-notice">
      <p>« {releasePreview.title} » sera annoncée à {releasePreview.recipientCount} membre(s) ayant choisi cet e-mail.</p>
      {!!releasePreview.recipientCount&&<label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} /> Je confirme cet envoi</label>}
      <button type="button" disabled={!serviceReady||busy||!confirmed||!releasePreview.recipientCount} onClick={()=>void run("release-send",{id:release,recipientCount:releasePreview.recipientCount,confirmed})}>Envoyer l’annonce</button>
    </div>}
    <details><summary>Historique des tentatives</summary>
      <label>État <select value={filter} onChange={event=>setFilter(event.target.value)}><option value="">Tous</option>{Object.entries(historyStates).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
      <ul>{data.history.map((row,index)=><li key={index}>{localDate.format(new Date(row.createdAt))} · {row.type==="test"?"Test administrateur":emailTypes[row.type][0]} · {historyStates[row.state]}{row.code?` · HTTP ${row.code}`:""}</li>)}</ul>
    </details>
    <p role="status">{error}</p>
  </section>;
}
