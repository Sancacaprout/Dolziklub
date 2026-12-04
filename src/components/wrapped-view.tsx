"use client";

import { useState } from "react";
import type { WrappedChapter, WrappedCollective, WrappedPersonal, WrappedProgress, WrappedRank } from "@/lib/wrapped-statistics";

const chapterTitles:Record<WrappedChapter,string>={intro:"Ton édition",albums:"Albums",jukebox:"Jukebox",chronologie:"Au fil de l’année",
  relations:"Affinités",communaute:"Vie du club",personnalite:"Personnalité",recap:"Récapitulatif"};
const decimal=(value:number|null)=>value===null?"Indisponible":value.toLocaleString("fr-FR",{maximumFractionDigits:2});
const date=(value:string)=>new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Paris"}).format(new Date(value));

function Results({rows}:{rows:WrappedRank[]}) {
  if (!rows.length) return <p>Aucun résultat calculable.</p>;
  return <ol>{rows.map(row=><li key={row.id} value={row.rank}>
    <strong>{row.title}</strong> · {decimal(row.value)} ({row.count}){row.detail&&<> · {row.detail}</>}
  </li>)}</ol>;
}

export function WrappedView({data,edition,refreshed,final,progress,onPreference,shareHref}:{
  data:WrappedPersonal|WrappedCollective; edition:number; refreshed:string; final:boolean; progress?:WrappedProgress|null;
  onPreference?:(value:Record<string,unknown>)=>Promise<boolean>; shareHref?:string;
}) {
  const personal="chapters" in data?data:null;
  const [chapter,setChapter]=useState<WrappedChapter>(()=>personal?.chapters.includes(progress?.chapter??"intro")?progress?.chapter??"intro":"intro");
  const [opened,setOpened]=useState(progress?.opened??false);
  const [shared,setShared]=useState(progress?.shared??false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const go=(next:WrappedChapter)=>{
    setChapter(next);
    if (opened) void onPreference?.({action:"chapter",chapter:next});
  };
  const launch=async()=>{
    setOpened(true);
    if (onPreference&&!await onPreference({action:"opened"})) setMessage("L’ouverture n’a pas pu être mémorisée.");
  };
  const share=async()=>{
    if (!onPreference||busy) return;
    setBusy(true);
    const success=await onPreference({action:"share",shared:!shared});
    if (success) setShared(!shared);
    setMessage(success?(shared?"Partage désactivé.":"Partage activé pour les membres connectés."):"Le partage n’a pas pu être modifié.");
    setBusy(false);
  };
  return <section className="note">
    <h2>{personal?.name??"Cérémonie collective"} · {edition}</h2>
    <p>{final?"Édition finalisée":"Résultats provisoires"} · Actualisation {date(refreshed)}.</p>
    <p>Période couverte {data.scope.firstEvent?<>du {date(data.scope.firstEvent)} au {date(data.scope.until)} (borne exclue)</>:"sans événement daté exploitable"}.</p>
    {message&&<p role="status">{message}</p>}
    {"awards" in data ? <>
      {data.awards.map(award=><section key={award.id}><h3>{award.label}</h3><p>{award.method}</p><Results rows={award.rows}/></section>)}
      {!!data.timeline.length&&<details><summary>Frise du club</summary><ul>{data.timeline.map((item,index)=><li key={index}>{date(item.at)} · {item.title}</li>)}</ul></details>}
    </> : <>
      {!opened&&<p><button className="button" type="button" onClick={()=>void launch()}>Ouvrir mon Wrapped</button></p>}
      {opened&&<nav className="sheet-tabs" aria-label="Chapitres du Wrapped">{data.chapters.map(item=><button type="button" key={item}
        className={item===chapter?"active":undefined} aria-pressed={item===chapter} onClick={()=>go(item)}>{chapterTitles[item]}</button>)}</nav>}
      {data.empty?<p>Aucune activité exploitable pour cette édition.</p>:opened&&<>
        {chapter==="intro"&&<p>Retrouve tes propositions, tes verdicts et ton activité au club.</p>}
        {chapter==="albums"&&<><p>{data.totals.albumsRated} albums évalués · moyenne {decimal(data.totals.givenAverage)}/5 · {data.totals.albumWords} mots.</p>
          <h3>Albums les mieux notés</h3><Results rows={data.topAlbums}/></>}
        {chapter==="jukebox"&&<><p>{data.totals.tracksRated} morceaux évalués · moyenne {decimal(data.totals.jukeboxGivenAverage)}/5.</p><Results rows={data.topTracks}/></>}
        {chapter==="chronologie"&&<ul>{data.time.activity.map(month=><li key={month.month}>{month.month} · {month.count} contributions datées</li>)}</ul>}
        {chapter==="relations"&&<><h3>Goûts en commun</h3><Results rows={data.relations.compatibility}/><h3>Opposé musical</h3><Results rows={data.relations.opposite}/></>}
        {chapter==="communaute"&&<p>{data.community.memes} mèmes · {data.community.reactions} réactions · {data.community.wheelyDays} jours Wheely.</p>}
        {chapter==="personnalite"&&<><h3>{data.personality.name}</h3><p>{data.personality.description}</p></>}
        {chapter==="recap"&&<p>{data.recap.albumsProposed} albums proposés · {data.recap.albumVerdicts} verdicts album · {data.recap.jukeboxVerdicts} verdicts Jukebox.</p>}
      </>}
      {onPreference&&<div>
        <button className="button button--dark" type="button" aria-pressed={shared} disabled={busy} onClick={()=>void share()}>
          {shared?"Désactiver le partage":"Partager avec les membres"}</button>
        {shared&&<p>Ce lien est accessible aux membres connectés et peut être révoqué. Une carte téléchargée et partagée hors site reste chez ses destinataires.
          {shareHref&&<> <a href={shareHref}>Lien de partage de l’édition</a></>}</p>}
      </div>}
    </>}
    <details><summary>Couverture des données</summary><ul>{data.scope.limitations.map(limit=><li key={limit}>{limit}</li>)}</ul></details>
  </section>;
}
