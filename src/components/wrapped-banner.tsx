"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { wrappedDate } from "@/lib/wrapped-design";
import "@/app/wrapped/wrapped.css";

export function WrappedBanner({edition,serverNow,opens,ends,refreshed}: {
  edition:number;serverNow:number;opens:number;ends:number;refreshed:string|null;
}) {
  const [now,setNow]=useState(serverNow);
  useEffect(()=>{
    const started=performance.now();
    const update=()=>setNow(serverNow+performance.now()-started);
    const interval=window.setInterval(update,1000);
    return ()=>window.clearInterval(interval);
  },[serverNow]);
  if (now>=ends) return null;
  const seconds=Math.max(0,Math.ceil((opens-now)/1000));
  const days=Math.floor(seconds/86400),hours=Math.floor(seconds/3600)%24,minutes=Math.floor(seconds/60)%60;
  return <aside className="dw-banner" aria-labelledby="dw-banner-title">
    <div><p className="dw-eyebrow">Édition {edition} · DOL ZIKLUB</p><h2 id="dw-banner-title">DOL <i>WRAPPED</i></h2></div>
    {seconds>0?<div className="dw-banner__ticket"><p>Ouverture le 15 décembre à 00 h, heure de Paris.</p>
      <time dateTime={new Date(opens).toISOString()}>{days} j {hours} h {minutes} min {seconds%60} s</time></div>:
      <div className="dw-banner__ticket"><p>Résultats provisoires{refreshed?` · Actualisation ${wrappedDate(refreshed)}`:""}</p>
        <div className="dw-actions"><Link className="dw-button" href={`/wrapped/${edition}`}>Mon DOL WRAPPED</Link>
          <Link className="dw-button dw-button--quiet" href={`/wrapped/${edition}?vue=ceremonie`}>La cérémonie du club</Link></div></div>}
  </aside>;
}
