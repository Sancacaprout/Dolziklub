"use client";

import { useMemo, useState } from "react";
import { WrappedView } from "./wrapped-view";
import { calculateWrapped, type WrappedCollective, type WrappedPersonal, type WrappedProgress } from "@/lib/wrapped-statistics";
import { wrappedFixture, wrappedFixtureModes, type WrappedFixtureMode } from "@/lib/wrapped-fixtures";

type Payload = {state:"loading"|"locked"|"empty"|"error"|"ready";
  snapshot?:{data:WrappedPersonal|WrappedCollective;refreshed:string;final:boolean;progress:WrappedProgress|null}};
const scenarios:Record<WrappedFixtureMode,string>={active:"Activité élevée",light:"Activité faible",empty:"Sans activité",ties:"Égalités",missing:"Métadonnées manquantes"};

export function WrappedWorkspace({edition,member,owner,roster,preview=false,opens}:{
  edition:number;member:string;owner:string;roster:{id:string;name:string}[];preview?:boolean;opens:string;
}) {
  const [kind,setKind]=useState<"personal"|"collective">("personal");
  const [selected,setSelected]=useState(owner);
  const [mode,setMode]=useState<WrappedFixtureMode>("active");
  const [theme,setTheme]=useState("dol");
  const [live,setLive]=useState(!preview);
  const [payload,setPayload]=useState<Payload|null>(null);
  const [simulation,setSimulation]=useState(false);
  const [revision,setRevision]=useState(0);
  const fixture=useMemo(()=>{
    if (!preview||live) return null;
    const specimen=wrappedFixture(mode,edition,roster.find(item=>item.id===selected)?.name??"Membre simulé");
    return calculateWrapped(specimen.source,specimen.catalogue,{edition,from:null,until:opens});
  },[mode,edition,selected,roster,opens,preview,live]);
  const data=fixture?(kind==="collective"?fixture.collective:fixture.people["fake-0"]):payload?.snapshot?.data;
  const viewKey=`${kind}:${selected}:${mode}:${revision}:${live}`;
  const request=async()=>{
    setPayload({state:"loading"});
    try {
      const params=new URLSearchParams({edition:String(edition),view:kind,member:selected,...(preview?{preview:"1"}:{})});
      const response=await fetch("/api/wrapped?"+params,{cache:"no-store"});
      setPayload(response.ok?await response.json() as Payload:{state:"error"});
      setRevision(value=>value+1);
    } catch {setPayload({state:"error"});}
  };
  const preference=async(value:Record<string,unknown>)=>{
    const response=await fetch("/api/wrapped",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({edition,...value})}).catch(()=>null);
    return response?.ok??false;
  };
  const clear=()=>setPayload(null);
  return <>
    {preview&&<p className="stamp">APERÇU ADMIN · {live?"DONNÉES RÉELLES AUTORISÉES":"SIMULATION"}</p>}
    <div className="note">
      <label>Vue <select value={kind} disabled={payload?.state==="loading"} onChange={event=>{setKind(event.target.value as typeof kind);clear();}}>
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
          <label> Thème de test <select value={theme} onChange={event=>setTheme(event.target.value)}>
            <option value="dol">DOL ZIKLUB</option><option value="noir">Noir</option><option value="papier">Papier</option>
          </select></label>
          <p><button className="button" type="button" onClick={()=>{setSimulation(true);setRevision(value=>value+1);}}>
            {simulation?"Rejouer l’ouverture":"Simuler le 15 décembre"}</button></p>
        </>}
      </>}
      {live&&<p><button className="button" type="button" disabled={payload?.state==="loading"} onClick={()=>void request()}>
        {payload?.state==="loading"?"Chargement…":"Consulter"}</button></p>}
    </div>
    {payload?.state==="locked"&&<p role="status">Ouverture le 15 décembre à minuit, heure de Paris.</p>}
    {payload?.state==="empty"&&<p role="status">Aucune donnée accessible pour cette sélection.</p>}
    {payload?.state==="error"&&<p role="status">Le Wrapped est indisponible pour cette sélection.</p>}
    {data&&(!fixture||simulation)&&<div data-wrapped-test-theme={preview?theme:undefined}>
      <WrappedView key={viewKey} edition={edition} data={data} refreshed={payload?.snapshot?.refreshed??opens}
        final={payload?.snapshot?.final??false} progress={payload?.snapshot?.progress}
        onPreference={!preview&&kind==="personal"&&member===owner?preference:undefined}
        shareHref={!preview&&kind==="personal"&&member===owner?`/wrapped/${edition}?membre=${owner}`:undefined}/>
    </div>}
  </>;
}
