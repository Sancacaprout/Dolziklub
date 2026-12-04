"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function WrappedBanner({edition,serverNow,opens,ends}: {
  edition:number;serverNow:number;opens:number;ends:number;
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
  return <aside className="note" aria-label="DOL WRAPPED">
    <strong>DOL WRAPPED {edition}</strong>{" "}
    {seconds>0
      ? <time dateTime={new Date(opens).toISOString()}>Ouverture dans {days} j {hours} h {minutes} min {seconds%60} s</time>
      : <Link className="text-link" href={`/wrapped/${edition}`}>Découvrir l’édition · résultats provisoires</Link>}
  </aside>;
}
