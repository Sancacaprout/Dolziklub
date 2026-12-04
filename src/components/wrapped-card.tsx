"use client";

import { useState } from "react";
import { wrappedImage, wrappedStyle } from "@/lib/wrapped-design";
import type { WrappedPersonal } from "@/lib/wrapped-statistics";
import { WrappedArt, WrappedAvatar } from "./wrapped-scenes";

type Art=ReturnType<typeof wrappedStyle>;
const side=1080;
function fitText(context:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,lineHeight:number,lines:number) {
  let remaining=value.trim();
  for (let index=0;index<lines&&remaining;index++) {
    let count=remaining.length;
    const final=index===lines-1;
    while (count>1&&context.measureText(remaining.slice(0,count)+(final&&count<remaining.length?"…":"")).width>width) count--;
    if (!final&&count<remaining.length) {
      const breakAt=remaining.lastIndexOf(" ",count);
      if (breakAt>count*.5) count=breakAt;
    }
    const label=remaining.slice(0,count).trim();
    context.fillText(label+(final&&count<remaining.length?"…":""),x,y+index*lineHeight,width);
    remaining=remaining.slice(count).trim();
  }
}

async function downloadCard(data:WrappedPersonal,edition:number,art:Art) {
  const best=data.topAlbums[0]?.media??data.topTracks[0]?.media;
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=side;
  const context=canvas.getContext("2d");
  if (!context) throw Error("canvas unavailable");
  await Promise.race([document.fonts.ready,new Promise(resolve=>window.setTimeout(resolve,700))]);
  const load=(url?:string|null)=>url?Promise.race([
    wrappedImage(url).catch(()=>null),new Promise<null>(resolve=>window.setTimeout(()=>resolve(null),1300)),
  ]):Promise.resolve(null);
  const [image,avatar]=await Promise.all([load(best?.cover),load(data.avatar)]);
  const {colors}=art;
  context.fillStyle=colors.base;context.fillRect(0,0,side,side);
  context.fillStyle=colors.surface;context.fillRect(40,40,1000,1000);
  context.lineWidth=4;context.strokeStyle=colors.border;context.strokeRect(40,40,1000,1000);
  context.fillStyle=colors.accent;context.fillRect(75,84,925,7);
  context.fillStyle=colors.text;
  context.font="bold 38px system-ui";context.fillText(`DOL WRAPPED · ${edition}`,78,146);
  if (avatar?.naturalWidth&&avatar.naturalHeight) {
    const square=Math.min(avatar.naturalWidth,avatar.naturalHeight);
    context.save();
    context.beginPath();context.arc(922,161,43,0,Math.PI*2);context.clip();
    context.drawImage(avatar,(avatar.naturalWidth-square)/2,(avatar.naturalHeight-square)/2,square,square,879,118,86,86);
    context.restore();
  }
  context.font="bold 96px system-ui";fitText(context,data.name,78,277,900,104,2);
  context.fillStyle=colors.accent;
  context.font="bold 42px system-ui";fitText(context,data.personality.name,82,450,890,48,1);
  context.fillStyle=colors.text;
  context.font="bold 65px system-ui";context.fillText(String(data.recap.albumsRated),83,580);
  context.font="32px system-ui";context.fillText("albums évalués",85,628);
  context.font="bold 65px system-ui";context.fillText(String(data.totals.verdicts),83,742);
  context.font="32px system-ui";context.fillText("verdicts rédigés",85,790);
  context.fillStyle=colors.shell;context.fillRect(664,518,313,313);
  if (image&&image.naturalWidth&&image.naturalHeight) {
    const scale=Math.min(313/image.naturalWidth,313/image.naturalHeight);
    const width=image.naturalWidth*scale,height=image.naturalHeight*scale;
    context.drawImage(image,664+(313-width)/2,518+(313-height)/2,width,height);
  } else {
    context.strokeStyle=colors.accent;context.lineWidth=3;
    for (const radius of [122,96,68,31]) {context.beginPath();context.arc(820,674,radius,0,Math.PI*2);context.stroke();}
  }
  context.strokeStyle=colors.border;context.strokeRect(664,518,313,313);
  if (best) {
    context.fillStyle=colors.text;context.font="bold 32px system-ui";
    fitText(context,best.title,82,902,883,37,2);
    context.fillStyle=colors.muted;context.font="25px system-ui";
    fitText(context,best.artist,84,984,880,28,1);
  }
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/png"));
  if (!blob) throw Error("export unavailable");
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=url;link.download=`dol-wrapped-${edition}.png`;
  document.body.append(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),20_000);
}

export function WrappedCard({data,edition,art,exportable,shareHref,onPreference,initialShared}:{
  data:WrappedPersonal;edition:number;art:Art;exportable:boolean;shareHref?:string;initialShared:boolean;
  onPreference?:(value:Record<string,unknown>)=>Promise<boolean>;
}) {
  const [shared,setShared]=useState(initialShared);
  const [writing,setWriting]=useState(false);
  const [exporting,setExporting]=useState(false);
  const [message,setMessage]=useState("");
  const best=data.topAlbums[0]?.media??data.topTracks[0]?.media;
  const save=async()=>{
    setExporting(true);
    try { await downloadCard(data,edition,art);setMessage("Carte PNG prête."); }
    catch {setMessage("La carte n’a pas pu être exportée.");}
    finally {setExporting(false);}
  };
  const share=async()=>{
    if (!onPreference||writing) return;
    setWriting(true);
    try {
      const success=await onPreference({action:"share",shared:!shared});
      if (success) setShared(!shared);
      setMessage(success?(shared?"Partage désactivé.":"Partage activé pour les membres connectés."):"Le partage n’a pas pu être modifié.");
    } finally {setWriting(false);}
  };
  return <div className="dw-card-wrap">
    <article className="dw-share-card" aria-label="Ta carte DOL WRAPPED">
      <p className="dw-eyebrow">DOL WRAPPED · {edition}</p>
      {data.avatar&&<WrappedAvatar name={data.name} avatar={data.avatar}/>}
      <h3>{data.name}</h3><p className="dw-card-identity">{data.personality.name}</p>
      <div className="dw-share-card__row">
        <p><b>{data.recap.albumsRated}</b> {data.recap.albumsRated===1?"album évalué":"albums évalués"}<br/>
        <b>{data.totals.verdicts}</b> {data.totals.verdicts===1?"verdict":"verdicts"}</p>
        <WrappedArt key={best?.cover} media={best}/>
      </div>
      {best&&<p><strong>{best.title}</strong> · {best.artist}</p>}
    </article>
    {(exportable||onPreference)&&<div className="dw-card-actions">
      <div className="dw-actions">
        {exportable&&<button type="button" className="dw-button" disabled={exporting} onClick={()=>void save()}>{exporting?"Préparation…":"Télécharger la carte PNG"}</button>}
        {onPreference&&<button type="button" className="dw-button dw-button--quiet" aria-pressed={shared} disabled={writing}
          onClick={()=>void share()}>{shared?"Désactiver le partage":"Partager le Wrapped aux membres"}</button>}
      </div>
      {shared&&shareHref&&<p><a href={shareHref}>Lien de partage réservé aux membres connectés</a></p>}
      {exportable&&<p className="dw-small">Une carte téléchargée et partagée hors site reste chez ses destinataires.</p>}
      {message&&<p role="status">{message}</p>}
    </div>}
  </div>;
}
