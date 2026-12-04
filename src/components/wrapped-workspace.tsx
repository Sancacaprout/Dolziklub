"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import "@/app/wrapped/wrapped.css";
import { isProfileThemeId, type ProfileThemeId } from "@/lib/profile-themes";
import type { WrappedExcerpt, WrappedTheme } from "@/lib/wrapped-design";
import { WrappedView } from "./wrapped-view";
import { calculateWrapped, type WrappedCollective, type WrappedPersonal, type WrappedProgress } from "@/lib/wrapped-statistics";
import { wrappedFixture, wrappedFixtureModes, type WrappedFixtureMode } from "@/lib/wrapped-fixtures";

export type WrappedPayload = {theme?:ProfileThemeId;state:"loading"|"locked"|"empty"|"error"|"ready";
  snapshot?:{data:WrappedPersonal|WrappedCollective;refreshed:string;final:boolean;progress:WrappedProgress|null}};
const scenarios:Record<WrappedFixtureMode,string>={active:"Activité élevée",light:"Activité faible",empty:"Sans activité",ties:"Égalités",missing:"Métadonnées manquantes"};

export function WrappedWorkspace({edition,member,owner,roster,preview=false,opens,initial,initialKind="personal"}:{
  edition:number;member:string;owner:string;roster:{id:string;name:string}[];preview?:boolean;opens:string;
  initial?:WrappedPayload;initialKind?:"personal"|"collective";
}) {
  const [kind,setKind]=useState<"personal"|"collective">(initialKind);
  const [selected,setSelected]=useState(owner);
  const [mode,setMode]=useState<WrappedFixtureMode>("active");
  const [theme,setTheme]=useState<WrappedTheme>("dol-ziklub");
  const [live,setLive]=useState(!preview);
  const [payload,setPayload]=useState<WrappedPayload|null>(initial??null);
  const preferenceQueue=useRef<Promise<boolean>>(Promise.resolve(true));
  const [simulation,setSimulation]=useState(false);
  const [revision,setRevision]=useState(0);
  const fixture=useMemo(()=>{
    if (!preview||live) return null;
    const specimen=wrappedFixture(mode,edition,roster.find(item=>item.id===selected)?.name??"Membre simulé");
    return calculateWrapped(specimen.source,specimen.catalogue,{edition,from:null,until:opens});
  },[mode,edition,selected,roster,opens,preview,live]);
  const data=fixture?(kind==="collective"?fixture.collective:fixture.people["fake-0"]):payload?.snapshot?.data;
  const viewKey=`${kind}:${selected}:${mode}:${revision}:${live}`;
  const query=(view:string=kind)=>new URLSearchParams({edition:String(edition),view,member:selected,...(preview?{preview:"1"}:{})});
  const request=async(view:string=kind)=>{
    setPayload({state:"loading"});
    try {
      const response=await fetch("/api/wrapped?"+query(view),{cache:"no-store"});
      setPayload(response.ok?await response.json() as WrappedPayload:{state:"error"});
      setRevision(value=>value+1);
    } catch {setPayload({state:"error"});}
  };
  const preference=(value:Record<string,unknown>)=>{
    const task=preferenceQueue.current.then(async()=>{
      const response=await fetch("/api/wrapped",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({edition,...value})}).catch(()=>null);
      return response?.ok??false;
    });
    preferenceQueue.current=task;
    return task;
  };
  const loadAudio=async()=>{
    const params=query();
    params.set("audio","1");
    const response=await fetch("/api/wrapped?"+params,{cache:"no-store"});
    if (!response.ok) throw Error("audio unavailable");
    return (await response.json() as {tracks:WrappedExcerpt[]}).tracks;
  };
  const chooseView=(view:"personal"|"collective")=>{
    setKind(view);
    if (!preview) void request(view);
    else setPayload(null);
  };
  const clear=()=>setPayload(null);
  return <>
    {preview&&<div className="dw-test-banner"><strong>MODE TEST — ADMINISTRATEUR</strong><span>{live?"Données réelles autorisées":"Simulation"}</span>
      <Link href="/admin" className="dw-button dw-button--quiet">Quitter le mode test</Link></div>}
    {!preview&&<nav className="dw-switch" aria-label="Expériences du Wrapped">
      <button className="dw-button dw-button--quiet" type="button" aria-pressed={kind==="personal"} disabled={payload?.state==="loading"} onClick={()=>chooseView("personal")}>Wrapped personnel</button>
      <button className="dw-button dw-button--quiet" type="button" aria-pressed={kind==="collective"} disabled={payload?.state==="loading"} onClick={()=>chooseView("collective")}>Cérémonie du club</button>
    </nav>}
    {preview&&<div className="dw-test-controls">
      <label>Vue <select value={kind} disabled={payload?.state==="loading"} onChange={event=>chooseView(event.target.value as typeof kind)}>
        <option value="personal">Wrapped personnel</option><option value="collective">Cérémonie collective</option>
      </select></label>
      {preview&&<>
        {kind==="personal"&&<label> Membre <select value={selected} disabled={payload?.state==="loading"}
          onChange={event=>{setSelected(event.target.value);clear();}}>{roster.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
        <label> Source <select value={live?"real":"fixture"} disabled={payload?.state==="loading"}
          onChange={event=>{setLive(event.target.value==="real");clear();}}><option value="fixture">Données fictives</option><option value="real">Réel autorisé</option></select></label>
        {!live&&<>
          <label> Scénario <select value={mode} onChange={event=>setMode(event.target.value as WrappedFixtureMode)}>
            {wrappedFixtureModes.map(item=><option key={item} value={item}>{scenarios[item]}</option>)}
          </select></label>
          <label> Thème de test <select value={theme} onChange={event=>{if(event.target.value==="monochrome"||isProfileThemeId(event.target.value))setTheme(event.target.value);}}>
            <option value="dol-ziklub">DOL ZIKLUB</option><option value="noir-cinema">Noir</option><option value="museum-white">Papier</option><option value="monochrome">Monochrome</option><option value="cassette-sunset">Cassette Sunset</option>
          </select></label>
          <p><button className="button" type="button" onClick={()=>{setSimulation(true);setRevision(value=>value+1);}}>
            {simulation?"Rejouer l’ouverture":"Simuler le 15 décembre"}</button></p>
        </>}
      </>}
      {live&&<p><button className="button" type="button" disabled={payload?.state==="loading"} onClick={()=>void request()}>
        {payload?.state==="loading"?"Chargement…":"Consulter"}</button></p>}
    </div>}
    {payload?.state==="loading"&&!preview&&<p className="dw-feedback" role="status">Ouverture du Wrapped…</p>}
    {payload?.state==="locked"&&<p role="status">Ouverture le 15 décembre à minuit, heure de Paris.</p>}
    {payload?.state==="empty"&&<p role="status">Aucune donnée accessible pour cette sélection.</p>}
    {payload?.state==="error"&&<p className="dw-feedback" role="status">Le Wrapped est indisponible pour cette sélection.{" "}
      {!preview&&<button type="button" className="dw-button dw-button--quiet" onClick={()=>void request()}>Réessayer</button>}</p>}
    {data&&(!fixture||simulation)&&<div data-wrapped-test-theme={preview?theme:undefined}>
      <WrappedView key={viewKey} edition={edition} data={data} refreshed={payload?.snapshot?.refreshed??opens}
        final={payload?.snapshot?.final??false} progress={payload?.snapshot?.progress}
        profile={fixture?theme:payload?.theme??"dol-ziklub"} preview={preview} demo={Boolean(fixture)} loadAudio={loadAudio}
        onPreference={!preview&&kind==="personal"&&member===owner?preference:undefined}
        shareHref={!preview&&kind==="personal"&&member===owner?`/wrapped/${edition}?membre=${owner}`:undefined}/>
    </div>}
  </>;
}
