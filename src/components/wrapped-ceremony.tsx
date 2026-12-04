"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { wrappedDate, wrappedMotion, wrappedNumber } from "@/lib/wrapped-design";
import type { WrappedCollective } from "@/lib/wrapped-statistics";
import { WrappedArt, WrappedAvatar } from "./wrapped-scenes";

type Award=WrappedCollective["awards"][number];
const awardSymbols=["◉","♫","✦","↗","＋","−","✺","◆","≈","◇"];
const awardUnit:Record<string,string>={album:"/ 5",jukebox:"/ 5",prescripteur:"/ 5",activite:"points / 100",
  genereux:"/ 5",severe:"/ 5",meme:"réactions",wheely:"points",controverse:"d’écart-type",artiste:"albums"};

function Podium({award,animated=false}:{award:Award;animated?:boolean}) {
  if (!award.rows.length) return <p className="dw-no-result">Aucun résultat disponible pour cette distinction.</p>;
  const ranks=[...new Set(award.rows.map(row=>row.rank))].sort((a,b)=>a-b);
  return <div className="dw-podium" data-timed={animated}>
    {ranks.map(rank=><section key={rank} data-rank={rank} className="dw-podium__step"
      style={{"--dw-medal-delay":`${wrappedMotion.podiumLead+(3-Math.min(3,rank))*wrappedMotion.podiumStep}ms`} as CSSProperties}>
      <p className="dw-podium__number">{rank}<sup>{rank===1?"re":"e"}</sup> place</p>
      {award.rows.filter(row=>row.rank===rank).map(row=><article key={row.id}>
        {row.media?.cover?<WrappedArt media={row.media}/>:row.avatar?<WrappedAvatar name={row.title} avatar={row.avatar}/>:<span className="dw-medal" aria-hidden="true"><i>{rank}</i></span>}
        {row.media?.href||row.profileHref?<a href={row.media?.href??row.profileHref}><strong>{row.title}</strong></a>:<strong>{row.title}</strong>}
        {row.media?.artist&&<span>{row.media.artist}</span>}
        <b>{wrappedNumber(row.value)} {awardUnit[award.id]}</b>
        <small>{row.detail??(
          ["album","jukebox","controverse","genereux","severe"].includes(award.id)?`${row.count} ${row.count===1?"note":"notes"}`:
            award.id==="prescripteur"?`${row.count} ${row.count===1?"proposition notée":"propositions notées"}`:
            award.id==="activite"?`${row.count} contributions retenues`:""
        )}</small>
      </article>)}
    </section>)}
  </div>;
}

export function WrappedCeremony({data,edition}:{data:WrappedCollective;edition:number}) {
  const count=data.awards.length;
  const [frame,setFrame]=useState(-2);
  const [paused,setPaused]=useState(false);
  const [hidden,setHidden]=useState(false);
  const elapsed=useRef(0);
  const playing=frame>=-1&&frame<count&&!paused&&!hidden;
  useEffect(()=>{
    const update=()=>setHidden(document.hidden);
    document.addEventListener("visibilitychange",update);
    return ()=>document.removeEventListener("visibilitychange",update);
  },[]);
  useEffect(()=>{
    if (!playing) return;
    const start=performance.now();
    const duration=frame===-1?wrappedMotion.ceremonyIntro:wrappedMotion.award;
    const timer=window.setTimeout(()=>{
      // Render cleanup runs after the state change, so reset after recording the previous frame.
      elapsed.current=-1;
      setFrame(value=>value+1);
    },Math.max(0,duration-elapsed.current));
    return ()=>{
      window.clearTimeout(timer);
      elapsed.current=elapsed.current<0?0:elapsed.current+performance.now()-start;
    };
  },[playing,frame]);
  const jump=(index:number)=>{
    elapsed.current=-1;
    setFrame(index);
    setPaused(false);
  };
  const award=data.awards[frame];
  const recap=frame>=count;
  return <section className="dw-ceremony" data-paused={paused||hidden}>
    <div className="dw-ceremony__screen" key={frame} data-format={award?frame%3:undefined}>
      {frame<-1?<div className="dw-ceremony__start"><p className="dw-eyebrow">DOL WRAPPED · {edition}</p>
        <h2>Les distinctions<br/>du club.</h2><p>Dix catégories, les verdicts de l’édition et les moments qui ont marqué le club.</p>
        <div className="dw-actions"><button type="button" className="dw-button" onClick={()=>jump(-1)}>Lancer la cérémonie</button>
          <button type="button" className="dw-button dw-button--quiet" onClick={()=>jump(count)}>Consulter les résultats</button></div>
      </div>:frame===-1?<div className="dw-ceremony__intro">
        <p className="dw-eyebrow">Les distinctions du club</p><div className="dw-ceremony__seal" aria-hidden="true">◉</div><h2>{edition}</h2>
      </div>:award?<div className="dw-ceremony__award">
        <header><span className="dw-award-mark" aria-hidden="true">{awardSymbols[frame]}</span>
          <p className="dw-eyebrow">Distinction {frame+1} / {count}</p><h2>{award.label}</h2><p>{award.method}</p></header>
        <Podium award={award} animated/>
      </div>:<div className="dw-ceremony__recap">
        <p className="dw-eyebrow">Le palmarès de l’édition</p><h2>Les distinctions {edition}</h2>
        {data.awards.map(item=><details key={item.id} open={item.id==="album"}><summary>{item.label}</summary>
          <p>{item.method}</p><Podium award={item}/></details>)}
        {!!data.timeline.length&&<div className="dw-timeline-block"><h3>Les moments du club</h3>
          <ol className="dw-timeline">{data.timeline.map((item,index)=><li key={`${item.at}:${index}`}>
            <time dateTime={item.at}>{wrappedDate(item.at)}</time><strong>{item.title}</strong></li>)}</ol>
        </div>}
      </div>}
    </div>
    {frame>=-1&&<nav className="dw-ceremony__controls" aria-label="Commandes de la cérémonie">
      {!recap&&<><button type="button" className="dw-button dw-button--quiet" disabled={frame===-1} onClick={()=>jump(frame-1)}>Précédent</button>
        <button type="button" className="dw-button" onClick={()=>setPaused(value=>!value)}>{paused?"Reprendre":"Pause"}</button>
        <button type="button" className="dw-button dw-button--quiet" onClick={()=>jump(frame+1)}>Suivant</button>
        <button type="button" className="dw-button dw-button--quiet" onClick={()=>jump(count)}>Récapitulatif</button></>}
      {recap&&<button type="button" className="dw-button" onClick={()=>jump(-1)}>Rejouer la cérémonie</button>}
    </nav>}
  </section>;
}
