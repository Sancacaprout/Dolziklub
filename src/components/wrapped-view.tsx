"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { wrappedCoverPalette, wrappedDate, wrappedMotion, wrappedStyle, type WrappedExcerpt, type WrappedTheme } from "@/lib/wrapped-design";
import type { WrappedChapter, WrappedCollective, WrappedPersonal, WrappedProgress } from "@/lib/wrapped-statistics";
import { WrappedCard } from "./wrapped-card";
import { WrappedCeremony } from "./wrapped-ceremony";
import { WrappedOpening } from "./wrapped-opening";
import { ClubScene, CriticScene, MusicScene, RelationsScene, YearScene } from "./wrapped-scenes";
import { WrappedSound } from "./wrapped-sound";

const scenes=[
  {id:"intro",title:"Ton année commence ici",layout:"figures",component:YearScene},
  {id:"albums",title:"Ton univers musical",layout:"gallery",component:MusicScene},
  {id:"critique",title:"Le critique",layout:"critic",component:CriticScene},
  {id:"relations",title:"Tes relations musicales",layout:"portraits",component:RelationsScene},
  {id:"chronologie",title:"Ta vie au DOL",layout:"timeline",component:ClubScene},
  {id:"personnalite",title:"Ton identité musicale",layout:"identity",component:null},
] as const;
type Scene=typeof scenes[number]["id"];
const aliases:Partial<Record<WrappedChapter,Scene>>={jukebox:"albums",communaute:"chronologie",recap:"personnalite"};

export function WrappedView({data,edition,refreshed,final,progress,onPreference,shareHref,profile,preview=false,demo=false,loadAudio}:{
  data:WrappedPersonal|WrappedCollective; edition:number; refreshed:string; final:boolean; progress?:WrappedProgress|null;
  onPreference?:(value:Record<string,unknown>)=>Promise<boolean>; shareHref?:string;profile:WrappedTheme;
  preview?:boolean;demo?:boolean;loadAudio:()=>Promise<WrappedExcerpt[]>;
}) {
  const personal="chapters" in data?data:null;
  const [opened,setOpened]=useState(Boolean(progress?.opened)||(!onPreference&&!preview));
  const [message,setMessage]=useState("");
  const [palette,setPalette]=useState<string[]>([]);
  const cover=(personal?.topAlbums[0]?.media??personal?.topTracks[0]?.media)?.cover;
  const seed=`${edition}:${personal?.username??"club"}`;
  const chapters=useMemo(()=>{
    const ids=new Set(personal?.chapters.map(id=>aliases[id]??id));
    return scenes.filter(item=>ids.has(item.id));
  },[personal?.chapters]);
  const initial=progress?.chapter?(aliases[progress.chapter]??progress.chapter):"intro";
  const [current,setCurrent]=useState<WrappedChapter>(chapters.some(item=>item.id===initial)?initial:"intro");
  const saved=useRef<WrappedChapter|null>(progress?.chapter??null);
  const journey=useRef<HTMLDivElement>(null);
  const restored=useRef(false);
  const write=useEffectEvent((chapter:WrappedChapter)=>{
    if (!onPreference||saved.current===chapter) return;
    saved.current=chapter;
    void onPreference({action:"chapter",chapter});
  });
  const chaptersReady=Boolean(personal&&!personal.empty&&opened);
  useEffect(()=>{
    if (!cover) return;
    let active=true;
    void wrappedCoverPalette(cover).then(result=>{if(active)setPalette(result);});
    return ()=>{active=false;};
  },[cover]);
  useEffect(()=>{
    const node=journey.current;
    if (!node||!chaptersReady) return;
    const sections=[...node.querySelectorAll<HTMLElement>("[data-wrapped-scene]")];
    let saveTimer:number|undefined;
    const observer=new IntersectionObserver(entries=>{
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const section=entry.target as HTMLElement;
        section.dataset.entered="true";
        const id=section.dataset.wrappedScene as WrappedChapter;
        setCurrent(id);
        window.clearTimeout(saveTimer);
        const supported=personal?.chapters.includes(id)?id:id==="albums"?"jukebox":id==="chronologie"?"communaute":id;
        saveTimer=window.setTimeout(()=>write(supported),wrappedMotion.progressDelay);
      }
    },{rootMargin:"-19% 0px -51% 0px"});
    sections.forEach(section=>observer.observe(section));
    const frame=requestAnimationFrame(()=>{
      if (restored.current)return;
      restored.current=true;
      const hash=location.hash.match(/^#dw-([a-z]+)$/)?.[1];
      const resume=hash??(initial!=="intro"?initial:null);
      if (resume) document.getElementById("dw-"+resume)?.scrollIntoView();
    });
    return ()=>{observer.disconnect();window.clearTimeout(saveTimer);cancelAnimationFrame(frame);};
  },[chaptersReady,initial,personal?.chapters]);
  const position= Math.max(0,chapters.findIndex(item=>item.id===current));
  const art=wrappedStyle(profile,palette,seed,current);
  const reveal=Boolean(personal&&!personal.empty&&!opened&&(onPreference||preview));
  const finish=()=>{
    setOpened(true);
    if (onPreference) void onPreference({action:"opened"}).then(ok=>{if(!ok)setMessage("L’ouverture n’a pas pu être mémorisée.");});
  };
  return <div className="dw-shell" style={art.variables} data-tone={art.dark?"dark":"light"} data-ornament={art.ornament}>
    <header className="dw-status"><div><strong>DOL WRAPPED</strong><span> / {edition}</span></div>
      <p>{final?"Édition finalisée":"Résultats provisoires"} · Actualisation {wrappedDate(refreshed)}.</p></header>
    {message&&<p role="status">{message}</p>}
    {reveal&&personal&&<WrappedOpening name={personal.name} edition={edition} cover={cover} onFinish={finish}/>}
    {"awards" in data?<WrappedCeremony data={data} edition={edition}/>
      :data.empty?<section className="dw-scene dw-empty"><p className="dw-eyebrow">{edition} · {data.name}</p><h2>Le premier sillon.</h2>
        <p>Aucune activité exploitable pour cette édition. Ton prochain verdict pourra ouvrir le récit.</p></section>
      :<div className="dw-journey" ref={journey}>
        <nav className="dw-nav" aria-label="Sommaire du Wrapped">
          <div className="dw-nav__progress" role="progressbar" aria-label="Chapitre actuel" aria-valuenow={position+1} aria-valuemin={1} aria-valuemax={chapters.length}>
            <span style={{width:`${(position+1)/chapters.length*100}%`}}/></div>
          <div className="dw-nav__links">{chapters.map((item,index)=><a key={item.id} href={`#dw-${item.id}`} aria-current={current===item.id?"location":undefined}>
            <span aria-hidden="true">{String(index+1).padStart(2,"0")}</span> {item.title}</a>)}</div>
        </nav>
        {chapters.map((item,index)=>{
          const SceneContent=item.component;
          const style=wrappedStyle(profile,palette,seed,item.id);
          return <section className="dw-scene" data-wrapped-scene={item.id} data-layout={item.layout} data-form={style.form}
            data-ornament={style.ornament} style={style.variables} id={`dw-${item.id}`} key={item.id} aria-labelledby={`dw-title-${item.id}`}>
            <header><p className="dw-eyebrow">{String(index+1).padStart(2,"0")} / {String(chapters.length).padStart(2,"0")} · {data.name}</p>
              <h2 id={`dw-title-${item.id}`}>{item.title}</h2></header>
            {SceneContent?<SceneContent data={data}/>:<>
              <div className="dw-identity"><p className="dw-eyebrow">Personnalité musicale</p><h3>{data.personality.name}</h3>
                <p>{data.personality.description}</p><p>{data.totals.albumVerdicts} verdicts album · {data.totals.jukeboxVerdicts} verdicts Jukebox · {data.totals.albumWords} mots sur les albums.</p></div>
              <WrappedCard data={data} edition={edition} art={style} exportable={Boolean(onPreference||preview)}
                onPreference={onPreference} shareHref={shareHref} initialShared={progress?.shared??false}/>
            </>}
          </section>;
        })}
      </div>}
    {!reveal&&("awards" in data||!data.empty)&&<WrappedSound key={seed} test={preview} demo={demo} load={loadAudio}/>}
    <details className="dw-coverage"><summary>Couverture des données</summary>
      <p>{data.scope.firstEvent?<>Première trace le {wrappedDate(data.scope.firstEvent)}. Borne de calcul le {wrappedDate(data.scope.until)} (exclue).</>:"Aucun événement daté exploitable."}</p>
      <ul>{data.scope.limitations.map(limit=><li key={limit}>{limit}</li>)}</ul>
    </details>
  </div>;
}
