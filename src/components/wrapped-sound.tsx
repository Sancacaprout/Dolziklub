"use client";

import { useState } from "react";
import { JukeboxPreview } from "./jukebox-preview";
import type { WrappedExcerpt } from "@/lib/wrapped-design";

const demoTracks:WrappedExcerpt[]=[
  {id:1,title:"Extrait de démonstration",artist:"DOL ZIKLUB",source:"/game/music/wheely-opening.m4a",href:null},
  {id:null,title:"Extrait indisponible · simulation",artist:"DOL ZIKLUB",source:null,href:null},
];

export function WrappedSound({load,test,demo=false}:{load:()=>Promise<WrappedExcerpt[]>;test:boolean;demo?:boolean}) {
  const [state,setState]=useState<"idle"|"loading"|"ready"|"error">("idle");
  const [tracks,setTracks]=useState<WrappedExcerpt[]>([]);
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  const open=async()=>{
    setState("loading");
    try { setTracks(demo?demoTracks:await load());setState("ready"); }
    catch {setState("error");}
  };
  const select=(next:number)=>{setPlaying(false);setIndex(next);};
  const track=tracks[index];
  return <aside className="dw-audio" aria-label="Bande-son du Wrapped" data-playing={playing}>
    {state!=="ready"?<button type="button" className="dw-button dw-button--quiet" onClick={()=>void open()} disabled={state==="loading"}>
      {state==="loading"?"Recherche des extraits…":state==="error"?"Réessayer la bande-son":"Ouvrir la bande-son"}</button>:track?<>
      <header className="dw-audio__title">
        <p><strong>{track.title}</strong><br/>{track.artist} · {index+1}/{tracks.length}</p>
        <div className="dw-actions">
          <button type="button" className="dw-button dw-button--quiet" disabled={index===0} onClick={()=>select(index-1)}>Précédent</button>
          <button type="button" className="dw-button dw-button--quiet" disabled={index===tracks.length-1} onClick={()=>select(index+1)}>Suivant</button>
          <button type="button" className="dw-button dw-button--quiet" onClick={()=>{setPlaying(false);setState("idle");setIndex(0);}}>Fermer</button>
        </div>
      </header>
      {track.source&&track.id!==null?<JukeboxPreview key={index} trackId={track.id} source={track.source} enabled test={test} demo={demo} onPlayingChange={setPlaying}/>
        :<p role="status">Extrait officiel indisponible pour ce morceau.</p>}
      {track.href&&<a href={track.href} target="_blank" rel="noreferrer">Ouvrir sur la plateforme officielle ↗</a>}
    </>:<p role="status">Aucune association d’extrait n’est disponible pour cette édition.</p>}
  </aside>;
}
