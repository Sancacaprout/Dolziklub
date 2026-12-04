"use client";

/* eslint-disable @next/next/no-img-element -- The club's bundled wordmark. */
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { wrappedImage, wrappedMotion } from "@/lib/wrapped-design";

export function WrappedOpening({name,edition,cover,onFinish}:{name:string;edition:number;cover?:string|null;onFinish:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  const [phase,setPhase]=useState<"preparing"|"reveal"|"static">("preparing");
  const [hidden,setHidden]=useState(false);
  const elapsed=useRef(0);
  const finish=useEffectEvent(onFinish);
  useEffect(()=>{
    const dialog=ref.current;
    dialog?.showModal();
    const update=()=>setHidden(document.hidden);
    document.addEventListener("visibilitychange",update);
    let current=true;
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer=window.setTimeout(()=>{if(current)setPhase("static");},wrappedMotion.introPrepare);
    const ready=reduced?Promise.resolve(false):Promise.all([
      document.fonts.ready,wrappedImage("/notifications/dol-ziklub-logo.png"),
      cover?wrappedImage(cover):Promise.resolve(null),
    ]).then(()=>true,()=>false);
    void ready.then(value=>{
      if(!current)return;
      window.clearTimeout(timer);
      setPhase(existing=>existing==="preparing"?(value?"reveal":"static"):existing);
    });
    return ()=>{
      current=false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",update);
      dialog?.close();
    };
  },[cover]);
  useEffect(()=>{
    if(phase!=="reveal"||hidden) return;
    if(document.hidden)return;
    const start=performance.now();
    const timer=window.setTimeout(()=>{if(!document.hidden)finish();},Math.max(0,wrappedMotion.intro-elapsed.current));
    return ()=>{window.clearTimeout(timer);elapsed.current+=performance.now()-start;};
  },[phase,hidden]);
  return <dialog ref={ref} className="dw-opening" data-phase={phase} data-paused={hidden} aria-labelledby="dw-opening-title"
    onCancel={event=>{event.preventDefault();onFinish();}}>
    <div className="dw-opening__disc" aria-hidden="true"><i/></div>
    <div className="dw-opening__text">
      <img src="/notifications/dol-ziklub-logo.png" alt="" width={100} height={100}/>
      <p className="dw-eyebrow">Édition {edition}</p><h2 id="dw-opening-title">DOL<br/>WRAPPED</h2><p>{name}</p>
      {phase==="preparing"&&<p className="dw-small" role="status">Préparation du premier chapitre…</p>}
    </div>
    <button className="dw-button dw-button--quiet dw-opening__skip" type="button" onClick={onFinish}>
      {phase==="static"?"Voir les chapitres":"Passer l’introduction"}</button>
  </dialog>;
}
