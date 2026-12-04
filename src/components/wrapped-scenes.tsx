"use client";

/* eslint-disable @next/next/no-img-element -- Existing catalogue covers and public artwork. */
import { useState, type CSSProperties, type ReactNode } from "react";
import { wrappedDate, wrappedNumber } from "@/lib/wrapped-design";
import type { WrappedMedia, WrappedPersonal, WrappedRank } from "@/lib/wrapped-statistics";

export function WrappedArt({media,priority=false}:{media?:WrappedMedia;priority?:boolean}) {
  const [broken,setBroken]=useState(false);
  return <span className="dw-art">
    <span aria-hidden="true" className="dw-art__grooves"><i/></span>
    {media?.cover&&!broken&&<img src={media.cover} alt={`Pochette de ${media.title}`} width={420} height={420}
      loading={priority?"eager":"lazy"} decoding="async" onError={()=>setBroken(true)}/>}
  </span>;
}

export function WrappedAvatar({name,avatar}:{name:string;avatar?:string}) {
  const [broken,setBroken]=useState(false);
  return <span className="dw-avatar" aria-hidden="true">{avatar&&!broken
    ?<img src={avatar} alt="" width={56} height={56} loading="lazy" decoding="async" onError={()=>setBroken(true)}/>
    :Array.from(name)[0]}</span>;
}

export function MediaGallery({title,rows,scale="/5"}:{title:string;rows:WrappedRank[];scale?:string}) {
  if (!rows.length) return null;
  return <div className="dw-gallery">
    <h3>{title}</h3>
    <ol>{rows.map((row,index)=>{
      const item=<><WrappedArt key={row.media?.cover} media={row.media} priority={index===0}/>
        <span className="dw-gallery__caption"><span className="dw-place">#{row.rank}</span>
          <strong>{row.title}</strong><span>{row.media?.artist}</span>
          <span>{wrappedNumber(row.value)}{scale} · {row.count} {row.count===1?"note":"notes"}</span>
          {row.detail&&<small>{row.detail}</small>}</span></>;
      return <li key={row.id} value={row.rank} data-winner={row.rank===1}>
        {row.media?.href?<a href={row.media.href}>{item}</a>:<div>{item}</div>}
      </li>;
    })}</ol>
  </div>;
}

export function Figures({items}:{items:[label:string,value:ReactNode][]}) {
  return <dl className="dw-figures">{items.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export function WrappedBars({title,rows,unit,limit}:{title:string;rows:{label:string;value:number}[];unit:string;limit?:number}) {
  if (!rows.length) return null;
  const max=limit??Math.max(1,...rows.map(row=>row.value));
  return <figure className="dw-bars"><figcaption>{title}</figcaption>
    <ol>{rows.map(row=><li key={row.label}><span>{row.label}</span>
      <span className="dw-bars__track" aria-hidden="true"><i style={{"--dw-bar":`${Math.max(0,Math.min(100,row.value/max*100))}%`} as CSSProperties}/></span>
      <b>{wrappedNumber(row.value)} {unit}</b></li>)}</ol>
  </figure>;
}

const counts=(rows:{title:string;count:number}[])=>rows.map(row=>({label:row.title,value:row.count}));
const units=(value:number|null,unit:string)=>value===null?"Indisponible":`${wrappedNumber(value)} ${unit}`;
export function YearScene({data}:{data:WrappedPersonal}) {
  const {totals,proposals}=data;
  return <>
    <div className="dw-count"><b aria-hidden="true" style={{"--dw-count-target":totals.albumsRated} as CSSProperties}/><span className="dw-sr-only">{totals.albumsRated}</span><span>{totals.albumsRated===1?"album évalué":"albums évalués"}</span></div>
    <Figures items={[
      ["Albums proposés",totals.albumsProposed],["Morceaux Jukebox évalués",totals.tracksRated],
      ["Verdicts rédigés",totals.verdicts],["Durée estimée des albums",totals.estimatedAlbumSeconds===null?"Indisponible":
        `${wrappedNumber(totals.estimatedAlbumSeconds/60,0)} min · ${totals.durationCoverage}/${totals.albumsRated} albums`],
    ]}/>
    {!!totals.albumsProposed&&<p>{proposals.classique} classiques · {proposals.global} globaux · {proposals.supplemental} supplémentaires.</p>}
    {!!proposals.jukebox&&<p>{proposals.jukebox} {proposals.jukebox===1?"morceau proposé et diffusé":"morceaux proposés et diffusés"} au Jukebox.</p>}
  </>;
}

export function MusicScene({data}:{data:WrappedPersonal}) {
  return <div className="dw-music">
    <MediaGallery title="Tes albums les mieux notés" rows={data.topAlbums}/>
    <MediaGallery title="Tes morceaux Jukebox les mieux notés" rows={data.topTracks}/>
    <div className="dw-gallery-pair">
      <MediaGallery title="L’album le moins bien noté" rows={data.worstAlbums}/>
      <MediaGallery title="Ta meilleure proposition" rows={data.bestProposal}/>
    </div>
    <div className="dw-chart-grid">
      <WrappedBars title="Artistes les plus évalués" rows={counts(data.artists)} unit="albums"/>
      <WrappedBars title="Genres représentés" rows={counts(data.genres)} unit="albums"/>
      <WrappedBars title="Décennies explorées" rows={counts(data.decades)} unit="albums"/>
    </div>
    {!!data.totals.yearCoverage&&<p className="dw-small">Année de sortie connue pour {data.totals.yearCoverage} sur {data.totals.albumsRated} albums.</p>}
  </div>;
}

export function CriticScene({data}:{data:WrappedPersonal}) {
  const {totals}=data;
  return <>
    <Figures items={[
      ["Note album donnée",units(totals.givenAverage,"/ 5")],["Note album reçue",units(totals.receivedAverage,"/ 5")],
      ["Note Jukebox donnée",units(totals.jukeboxGivenAverage,"/ 5")],["Note Jukebox reçue",units(totals.jukeboxReceivedAverage,"/ 5")],
      ["5 sur 5",totals.perfect],["Notes album sous 2,5",totals.low],["Mots sur les albums",totals.albumWords],
      ["Mots sur le Jukebox",totals.jukeboxWords],["Critique album la plus longue",units(totals.longestReview,"mots")],
      ["Verdicts en retard",totals.late===null?"Échéances indisponibles":`${totals.late} sur ${totals.deadlineCoverage} datés`],
    ]}/>
    {!!totals.albumVerdicts&&<WrappedBars title="Distribution des notes album" rows={data.distribution.map(row=>({label:`${wrappedNumber(row.score)} / 5`,value:row.count}))} unit="notes"/>}
    {!!totals.longestReviews.length&&<p>Critique la plus longue pour {totals.longestReviews.map(row=>row.work?.title).filter(Boolean).join(" · ")}.</p>}
    {!!data.gap.length&&<div className="dw-aside"><h3>Le plus grand désaccord</h3>
      {data.gap.map(row=><p key={row.id}><strong>{row.title}</strong> · {wrappedNumber(row.personal)} / 5 pour toi, {wrappedNumber(row.club)} / 5
      chez les autres, sur {row.count} {row.count===1?"membre":"membres"}.</p>)}</div>}
  </>;
}

export function RelationsScene({data}:{data:WrappedPersonal}) {
  const {relations}=data;
  const lines=[
    {label:"Ton meilleur prescripteur",unit:" / 5",count:"verdicts",rows:relations.proposers},
    {label:"Vos goûts se retrouvent",unit:" %",count:"albums communs",rows:relations.compatibility},
    {label:"Votre opposé musical",unit:" %",count:"albums communs",rows:relations.opposite},
    {label:"Vos échanges d’albums",unit:" échanges",count:"",rows:relations.exchanges},
    {label:"Les meilleures notes reçues",unit:" / 5",count:"verdicts",rows:relations.bestReceived},
    {label:"Les notes reçues les plus basses",unit:" / 5",count:"verdicts",rows:relations.worstReceived},
  ];
  return <div className="dw-relations">{lines.filter(line=>line.rows.length).map(line=><div key={line.label}>
    <h3>{line.label}</h3>
    {line.rows.map(row=><div className="dw-portrait" key={row.id}><WrappedAvatar name={row.title} avatar={row.avatar}/>
      <div>{row.profileHref?<a href={row.profileHref}><strong>{row.title}</strong></a>:<strong>{row.title}</strong>}
        <p><b>{wrappedNumber(row.value)}{line.unit}</b>{line.count&&<> · {row.count} {line.count}</>}</p>
        {row.detail&&<small>{row.detail}</small>}</div></div>)}
  </div>)}</div>;
}

export function ClubScene({data}:{data:WrappedPersonal}) {
  const {time,community}=data;
  return <>
    <div className="dw-chart-grid">
      <WrappedBars title="Contributions par mois" rows={time.activity.map(row=>({label:row.month,value:row.count}))} unit="contributions"/>
      <WrappedBars title="Moyenne au fil des tirages" rows={time.drawRatings.map(row=>({label:`Tirage ${row.draw} · ${row.count} notes`,value:row.mean??0}))}
        unit="/ 5" limit={5}/>
    </div>
    {!!time.mostActive.length&&<p><b>Mois le plus actif</b> · {time.mostActive.map(row=>row.month).join(" et ")} · {time.mostActive[0].count} contributions.</p>}
    {!!time.discoveredGenres.length&&<details><summary>Premiers genres évalués dans cette édition</summary>
      <ul className="dw-timeline">{time.discoveredGenres.map(row=><li key={row.genre}><time>{row.month}</time><b>{row.genre}</b></li>)}</ul>
    </details>}
    <Figures items={[
      ["Mèmes publiés",community.memes],["Réactions données",community.reactions],["Réactions reçues",community.receivedReactions],
      ["Commentaires de mèmes",community.comments],["Jours Wheely enregistrés",community.wheelyDays],
      ["Record Wheely connu",units(community.wheelyRecord?.score??null,"points")],
    ]}/>
    {community.wheelyRecord&&<p className="dw-small">Record enregistré le {wrappedDate(community.wheelyRecord.at)}.</p>}
  </>;
}
