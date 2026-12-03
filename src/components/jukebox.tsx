"use client";

/* eslint-disable @next/next/no-img-element -- Deezer hosts the covers and audio excerpts. */
import Link from "next/link";
import { useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties } from "react";
import { awardKeys,awards,durationLabel,formatJukeboxDate,jukeboxDistinctions,
  type Award,type JukeboxData,type JukeboxDetail,type JukeboxEntry,type JukeboxPerson,type JukeboxResult,type JukeboxTrack } from "@/lib/jukebox";
import { editTestReview, simulateJukebox, testJukeboxDetail, testScenarios, type TestReviews, type TestScenario } from "@/lib/jukebox-simulation";
import { jukeboxDisc, jukeboxTheme } from "@/lib/jukebox-appearance";
import { RatingDisplay } from "@/components/rating-display";
import { JukeboxProposal,jukeboxRequest } from "@/components/jukebox-proposal";

type Tab = "air" | "history" | "charts";
const tabs: {id:Tab;label:string}[] = [{id:"air",label:"En diffusion"},{id:"history",label:"Historique"},{id:"charts",label:"Palmarès"}];
const slotLabels = { free:"Libre",reserved:"Réservé",expired:"Créneau vide",active:"En diffusion",ended:"Terminé",withdrawn:"Retiré" };
const deliveryLabels: Record<string,string> = {pending:"en file",processing:"en cours",accepted:"acceptés",temporary:"à réessayer",failed:"échoués",cancelled:"annulés",uncertain:"incertains"};
const auditLabels: Record<string,string> = {reserve:"Réservation",replace:"Remplacement",note:"Présentation modifiée",cancel:"Annulation",withdraw:"Retrait de la diffusion",move:"Créneau avancé",moderate:"Verdict retiré"};
const ratingText = (value: number | null,count: number) => value === null
  ? "Aucun verdict"
  : `${value.toLocaleString("fr-FR",{maximumFractionDigits:2})}/5 · ${count} verdict${count===1?"":"s"}`;
const deezerUrl = (id: number) => `https://www.deezer.com/track/${id}`;

function Avatar({ person,base }: {person:JukeboxPerson;base:string}) {
  const avatar = person.avatarPath && base ? base.replace(/\/$/,"") + "/" + person.avatarPath.split("/").map(encodeURIComponent).join("/") : null;
  return <span className="jb-person">
    {avatar ? <img src={avatar} alt="" width={28} height={28} /> : <span aria-hidden="true">{person.name.slice(0,1)}</span>}
    {person.username ? <Link href={`/membres/${encodeURIComponent(person.username)}`}>{person.name}</Link> : person.name}
  </span>;
}

function Countdown({ until, initial }: {until:string;initial:string}) {
  const [offset,setOffset] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(()=>setOffset(Date.now()-start),1000);
    return ()=>window.clearInterval(timer);
  },[until,initial]);
  const total = Math.max(0,Math.floor((new Date(until).getTime()-new Date(initial).getTime()-offset)/1000));
  const days = Math.floor(total/86400);
  const hours = Math.floor(total/3600)%24;
  const minutes = Math.floor(total/60)%60;
  return <span className="jb-countdown">{days > 0 ? `${days} j ` : ""}{hours} h {String(minutes).padStart(2,"0")} min {String(total%60).padStart(2,"0")} s</span>;
}

function Cover({ track }: {track:JukeboxTrack | null}) {
  const [broken,setBroken]=useState(false);
  return track?.cover && !broken ? <img className="jb-cover" src={track.cover} alt={`Pochette de ${track.title}`} onError={()=>setBroken(true)} />
    : <div className="jb-cover jb-cover--empty" aria-hidden="true"><span>◉</span></div>;
}

const atmosphereColors = ["base","glow","edge","surface","text","muted","border","accent","onAccent"] as const;

function JukeboxAtmosphere({ theme }: { theme: ReturnType<typeof jukeboxTheme> }) {
  useLayoutEffect(() => {
    const body = document.body;
    return () => {
      body.removeAttribute("data-jb-atmosphere");
      for (const color of atmosphereColors) body.style.removeProperty("--jb-scene-" + color);
    };
  },[]);
  useLayoutEffect(() => {
    const body = document.body;
    if (!theme) {
      body.removeAttribute("data-jb-atmosphere");
      return;
    }
    for (const color of atmosphereColors) body.style.setProperty("--jb-scene-" + color, theme[color]);
    body.dataset.jbAtmosphere = theme.dark ? "dark" : "light";
  },[theme]);
  return null;
}

function TrackPlayer({ track, onPlayingChange }: {track:JukeboxTrack; onPlayingChange:(playing:boolean)=>void}) {
  const [unavailable,setUnavailable]=useState(false);
  const query = encodeURIComponent(`${track.title} ${track.artist}`);
  return <>
    {track.preview && !unavailable
      ? <audio controls preload="metadata" src={track.preview} aria-label={`Extrait Deezer de ${track.title}`}
          onPlaying={()=>onPlayingChange(true)} onPause={()=>onPlayingChange(false)} onWaiting={()=>onPlayingChange(false)}
          onEnded={()=>onPlayingChange(false)} onEmptied={()=>onPlayingChange(false)}
          onError={()=>{onPlayingChange(false);setUnavailable(true);}} />
      : <p className="jb-muted">Extrait indisponible. Le titre complet est sur Deezer.</p>}
    <div className="jb-inks">
      <a className="button" href={deezerUrl(track.id)} target="_blank" rel="noreferrer">Écouter sur Deezer ↗</a>
      <a className="button button--dark" href={`https://open.spotify.com/search/${query}`} target="_blank" rel="noreferrer">Chercher sur Spotify ↗</a>
      <a className="button button--dark" href={`https://www.youtube.com/results?search_query=${query}`} target="_blank" rel="noreferrer">Chercher sur YouTube ↗</a>
    </div>
  </>;
}

function TrackFeature({ entry, now, result, avatarBase, onCopyLink }: {
  entry:JukeboxEntry; now:string; result?:JukeboxResult; avatarBase:string; onCopyLink?: boolean;
}) {
  const track=entry.track;
  const [playing,setPlaying]=useState(false);
  const label=useMemo(()=>jukeboxTheme(track?.palette)?.label,[track?.palette]);
  if (!track) return <section className="jb-panel"><h2>Morceau retiré</h2><p>{formatJukeboxDate(entry.slot)}</p></section>;
  const active = Date.parse(now)>=Date.parse(entry.start) && Date.parse(now)<Date.parse(entry.end);
  const disc=jukeboxDisc(track.year);
  const discStyle={ "--jb-disc-label":label } as CSSProperties;
  return <section className="jb-feature">
    <div className={disc ? "jb-sleeve" : "jb-sleeve jb-sleeve--cover-only"}>
      {disc && <div className="jb-disc" data-disc={disc} data-playing={playing} style={discStyle} aria-hidden="true">
        <div className="jb-disc__face" />
      </div>}
      <div className="cover-frame"><Cover track={track} /></div>
    </div>
    <div className="jb-feature__copy">
      <p className="eyebrow">{active ? "EN DIFFUSION" : formatJukeboxDate(entry.slot)}</p>
      <h2>{track.title}</h2><p className="jb-artist">{track.artist}</p>
      <p className="jb-muted">{[track.album,track.year,durationLabel(track.duration)].filter(Boolean).join(" · ")}</p>
      <p className="jb-credit">Proposé par <Avatar person={entry.owner} base={avatarBase} /></p>
      {entry.note && <blockquote>{entry.note}</blockquote>}
      <p><span className={result?.count ? "rating" : "rating rating--pending"}>{ratingText(result?.average ?? null,result?.count ?? 0)}</span></p>
      {active ? <p className="jb-muted">Fin dans <Countdown key={entry.end} until={entry.end} initial={now} /></p>
        : <p className="jb-muted">Du {formatJukeboxDate(entry.slot)} au {formatJukeboxDate(entry.end)}</p>}
      <TrackPlayer track={track} onPlayingChange={setPlaying}/>
      {onCopyLink && <Link className="text-link" href={`/jukebox?morceau=${entry.id}`}>Lien vers ce morceau</Link>}
    </div>
  </section>;
}

type ReviewAction = "saveReview" | "deleteReview" | "moderate";
type ReviewFields = { rating?: number; comment?: string; verdict?: string; reason?: string };

function Verdicts({ detail, avatarBase, admin, onChange, onTestReview }: {
  detail: JukeboxDetail; avatarBase: string; admin: boolean; onChange: () => Promise<void>;
  onTestReview?: (action: Exclude<ReviewAction, "moderate">, fields: ReviewFields) => void;
}) {
  const own=detail.reviews.find(review=>review.own && !review.hidden);
  const [rating,setRating]=useState(own ? String(own.rating) : "");
  const [comment,setComment]=useState(own?.comment ?? "");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const act = async (action: ReviewAction, extra: ReviewFields = {}) => {
    if (busy) return;
    setBusy(true);setMessage("");
    try {
      if (onTestReview) {
        if (action === "moderate") return;
        onTestReview(action, extra);
      } else {
        await jukeboxRequest("",{action,id:detail.id,...extra});
      }
      if (action==="deleteReview"){setRating("");setComment("");}
      if (!onTestReview) await onChange();
      setMessage(action==="saveReview"
        ? (onTestReview ? "Verdict simulé." : "Verdict enregistré.")
        : "Verdict retiré.");
    } catch (reason) {setMessage(reason instanceof Error ? reason.message : "Le verdict n’a pas pu être enregistré.");}
    finally {setBusy(false);}
  };
  return <section className="jb-panel jb-verdicts">
    <h3>Verdicts</h3>
    {detail.canReview && <form onSubmit={event=>{event.preventDefault();void act("saveReview",{rating:Number(rating),comment});}}>
      <label>Ta note sur 5 <select required value={rating} onChange={event=>setRating(event.target.value)}>
        <option value="">Choisir une note</option>
        {Array.from({length:11},(_,index)=><option key={index} value={index/2}>{String(index/2).replace(".",",")}</option>)}
      </select></label>
      <label>Ton avis <textarea rows={3} required maxLength={4000} value={comment} onChange={event=>setComment(event.target.value)} /></label>
      <button type="submit" className="button" disabled={busy || !comment.trim() || rating===""}>Enregistrer mon verdict</button>
      {own && <button type="button" className="button button--dark" disabled={busy} onClick={()=>{
        if(window.confirm("Supprimer ton verdict ?"))void act("deleteReview");
      }}>Supprimer mon verdict</button>}
    </form>}
    {detail.ownHidden && <p>Ton verdict a été retiré par la modération.</p>}
    {message && <p role="status">{message}</p>}
    {!detail.reviews.length && <p>Aucun verdict.</p>}
    {detail.reviews.map(review=><article className="jb-review" key={review.id}>
      <header><Avatar person={review.author} base={avatarBase}/><RatingDisplay rating={review.rating}/></header>
      <p>{review.comment}</p>
      {review.hidden && <small>Retiré de la vue des membres</small>}
      {admin && !review.hidden && <button className="button button--dark" type="button" disabled={busy} onClick={()=>{
        const reason=window.prompt("Motif du retrait de ce verdict");
        if(reason?.trim() && window.confirm("Retirer ce verdict du palmarès et de la vue des membres ?")) void act("moderate",{verdict:review.id,reason});
      }}>Retirer le verdict</button>}
    </article>)}
  </section>;
}

function TrackList({ results,onOpen,winners }: {results:JukeboxResult[];onOpen:(id:string)=>void;winners?:Map<string,string[]>}) {
  return <div className="jb-gallery">
    {results.map(entry=><article className="jb-tile" key={entry.id}>
      <button type="button" onClick={()=>onOpen(entry.id)}>
        <span className="cover-frame"><Cover key={entry.track?.id} track={entry.track}/></span>
        <span className="eyebrow">{formatJukeboxDate(entry.slot)}</span>
        <b>{entry.track?.title ?? "Morceau retiré"}</b>
        <span>{entry.track?.artist}</span>
        <small>{ratingText(entry.average,entry.count)}</small>
        {!!winners?.get(entry.id)?.length && <small>{winners.get(entry.id)?.join(" · ")}</small>}
      </button>
    </article>)}
  </div>;
}

export function Jukebox({ avatarBase,initialTrack,admin=false,canTest=false,testExit }: {
  avatarBase: string; initialTrack?: string; admin?: boolean; canTest?: boolean; testExit?: "/jukebox" | "/admin/jukebox";
}) {
  const test = Boolean(testExit);
  const [tab,setTab]=useState<Tab>(initialTrack?"history":"air");
  const [liveData,setLiveData]=useState<JukeboxData | null>(null);
  const [scenario,setScenario]=useState<TestScenario>("empty");
  const [testTracks,setTestTracks]=useState<JukeboxTrack[]>([]);
  const [testReviews,setTestReviews]=useState<TestReviews>({});
  const [replay,setReplay]=useState(0);

  const [selectedId,setSelectedId]=useState<string | null>(initialTrack ?? null);
  const [detail,setDetail]=useState<JukeboxDetail | null>(null);
  const [proposal,setProposal]=useState<JukeboxEntry | "new" | null>(null);
  const [message,setMessage]=useState("");
  const [detailError,setDetailError]=useState("");
  const [actionBusy,setActionBusy]=useState(false);
  const [historyPage,setHistoryPage]=useState(0);
  const [search,setSearch]=useState("");
  const [weekFilter,setWeekFilter]=useState("");
  const [dateFilter,setDateFilter]=useState("");
  const [ownerFilter,setOwnerFilter]=useState("");
  const [noteFilter,setNoteFilter]=useState("");
  const [awardFilter,setAwardFilter]=useState<Award | "">("");
  const [chartWeek,setChartWeek]=useState("");

  const data=useMemo(() => test ? simulateJukebox(scenario,testTracks,testReviews) : liveData,
    [test,scenario,testTracks,testReviews,liveData]);
  const chooseTestTrack=useCallback((track: JukeboxTrack) => {
    setTestTracks(tracks => [track,...tracks.filter(item => item.id !== track.id)].slice(0,3));
    setScenario("playing");
    setReplay(value => value + 1);
    setProposal(null);
    setSelectedId(null);
    setTab("air");
  },[]);

  const activeTestTrack=testTracks[0]?.id;
  useEffect(() => {
    if (!test || scenario !== "ending" || !activeTestTrack) return;
    const finish=window.setTimeout(() => setScenario("ended"),15_000);
    return () => window.clearTimeout(finish);
  },[test,scenario,activeTestTrack,replay]);

  const catalogueRequest=useRef<AbortController | null>(null);
  const query=admin?"?admin=1":"";
  const refresh=useCallback(async ()=>{
    if (test) return;
    catalogueRequest.current?.abort();
    const controller=new AbortController();
    catalogueRequest.current=controller;
    try {
      const result=await jukeboxRequest<JukeboxData>(query,undefined,controller.signal);
      if(!controller.signal.aborted)setLiveData(result);
    } catch(reason) {
      if(!controller.signal.aborted)setMessage(reason instanceof Error?reason.message:"Le Jukebox est indisponible.");
    }
  },[query,test]);
  useEffect(()=>{
    const timer=window.setTimeout(()=>void refresh(),0);
    return ()=>{window.clearTimeout(timer);catalogueRequest.current?.abort();};
  },[refresh]);
  const nextChange=data?.nextChange;
  const serverNow=data?.now;
  useEffect(()=>{
    if(test || !nextChange || !serverNow)return;
    const when=Math.max(1000,Date.parse(nextChange)-Date.parse(serverNow)+250);
    const timer=window.setTimeout(()=>void refresh(),when);
    const restore=()=>{if(!document.hidden && Date.now() >= Date.parse(nextChange))void refresh();};
    document.addEventListener("visibilitychange",restore);
    return ()=>{window.clearTimeout(timer);document.removeEventListener("visibilitychange",restore);};
  },[nextChange,serverNow,refresh,test]);

  const active=data?.schedule.find(slot=>slot.status==="active")?.entry ?? null;
  const viewId=selectedId ?? (tab==="air"?active?.id:null);
  const detailRequest=useRef<AbortController | null>(null);
  const refreshDetail=useCallback(async ()=>{
    detailRequest.current?.abort();
    if (test || !viewId) return;
    const controller=new AbortController();
    detailRequest.current=controller;
    try {
      const result=await jukeboxRequest<JukeboxDetail>(`?id=${encodeURIComponent(viewId)}${admin?"&admin=1":""}`,undefined,controller.signal);
      if(!controller.signal.aborted){setDetail(result);setDetailError("");}
    } catch(reason) {
      if(!controller.signal.aborted)setDetailError(reason instanceof Error?reason.message:"Ce morceau est indisponible.");
    }
  },[admin,viewId,test]);

  useEffect(()=>{
    const timer=window.setTimeout(()=>void refreshDetail(),0);
    return ()=>{window.clearTimeout(timer);detailRequest.current?.abort();};
  },[refreshDetail,serverNow]);

  const rows=useMemo(()=>data?.archive ?? [],[data]);
  const finished=useMemo(()=>rows.filter(row=>row.state==="booked" && row.track && data && Date.parse(row.end)<=Date.parse(data.now)),[data,rows]);
  const winning=useMemo(()=>{
    const map=new Map<string,string[]>();
    const weekly=new Map<string,JukeboxResult[]>();
    for(const entry of finished){
      if(entry.week===data?.week&&!data.sunday)continue;
      const group=weekly.get(entry.week)??[]; group.push(entry); weekly.set(entry.week,group);
    }
    for(const group of weekly.values()){
      const awardsForWeek=jukeboxDistinctions(group);
      for(const award of awardKeys)for(const winner of awardsForWeek[award]){
        const titles=map.get(winner.id)??[]; titles.push(awards[award]);map.set(winner.id,titles);
      }
    }
    return map;
  },[finished,data]);

  const shown=test && data
    ? testJukeboxDetail(rows.find(row => row.id === viewId),data.now,testReviews)
    : detail?.id===viewId?detail:null;
  const displayed=selectedId?shown:tab==="air"?active:null;
  const atmospherePalette=admin || data?.sunday ? undefined : active?.track?.palette;
  const atmosphere=useMemo(()=>jukeboxTheme(atmospherePalette),[atmospherePalette]);
  const open=(id:string)=>{setSelectedId(id);setDetailError("");};
  const go=(target:Tab)=>{setTab(target);setSelectedId(null);setDetailError("");};
  const refreshCurrent=refresh;
  const mutation=async(action:string,entry?:JukeboxEntry)=>{
    if(test||actionBusy)return;
    const needsReason=action==="compact"||action==="withdraw"||(admin&&!entry?.own);
    const reason=needsReason?window.prompt("Motif de l’action"):null;
    if(needsReason&&!reason?.trim())return;
    if(action!=="compact"&&!window.confirm(action==="withdraw"?"Retirer ce morceau de la diffusion et du palmarès ?":"Annuler cette réservation ?"))return;
    setActionBusy(true);setMessage("");
    try{
      await jukeboxRequest("",{action,id:entry?.id,reason});
      setMessage(action==="compact"?"Programmation réorganisée.":action==="withdraw"?"Morceau retiré.":"Réservation annulée.");
      setSelectedId(null);await refresh();
    }catch(error){setMessage(error instanceof Error?error.message:"L’action a échoué.");}
    finally{setActionBusy(false);}
  };

  const found=rows.filter(row=>(!weekFilter||row.week===weekFilter)&&(!dateFilter||row.slot===dateFilter)&&(!ownerFilter||row.owner.username===ownerFilter)
    &&(!noteFilter||(noteFilter==="none"?row.average===null:row.average!==null&&row.average>=Number(noteFilter)))
    &&(!awardFilter||winning.get(row.id)?.includes(awards[awardFilter]))
    &&(!search.trim()||`${row.track?.title??""} ${row.track?.artist??""}`.toLocaleLowerCase("fr").includes(search.trim().toLocaleLowerCase("fr"))));
  const weeks=[...new Set(rows.map(row=>row.week))];
  const owners=new Map(rows.flatMap(row=>row.owner.username?[[row.owner.username,row.owner.name]]:[]));
  const scoped=chartWeek?finished.filter(row=>row.week===chartWeek):finished;
  const leaders=jukeboxDistinctions(scoped);
  const voteTotal=scoped.reduce((total,row)=>total+row.count,0);
  const totalScore=scoped.reduce((total,row)=>total+(row.average??0)*row.count,0);
  const activeResult=displayed?rows.find(row=>row.id===displayed.id):undefined;
  const sundayRank=finished.filter(row=>row.week===data?.week)
    .sort((a,b)=>(b.average??-1)-(a.average??-1)||b.slot.localeCompare(a.slot));
  const sundayHasTie=sundayRank.some((row,index)=>row.average!==null && row.average===sundayRank[index+1]?.average);

  const changeTestScenario=(value: TestScenario)=>{
    setScenario(value);
    setReplay(count => count + 1);
    go("air");
  };
  const changeTestReview=(trackId: number, action: "saveReview" | "deleteReview" | "sample", fields: ReviewFields = {})=>{
    setTestReviews(reviews => ({
      ...reviews,
      [trackId]:editTestReview(reviews[trackId] ?? [],action,fields.rating,fields.comment),
    }));
  };

  return <main className="page jukebox-page">
      <JukeboxAtmosphere theme={atmosphere} />
      {testExit && <div className="jb-test-banner">
        <strong>MODE TEST — ADMINISTRATEUR</strong>
        <Link className="button button--dark" href={testExit} replace onNavigate={()=>{
          setTestTracks([]);
          setTestReviews({});
          setProposal(null);
          changeTestScenario("empty");
        }}>Quitter le mode test</Link>
      </div>}
      <header>
        <p className="eyebrow">{admin?"ADMINISTRATION":"DOL ZIKLUB"}</p>
        <h1>Le Jukebox</h1>
        {admin?<Link className="text-link" href="/admin">← Administration</Link>:<p className="page-lede">Un morceau à partager. Deux jours pour en parler.</p>}
        {!test && (admin || canTest) && <p><Link className="text-link" href={admin ? "/admin/jukebox/test" : "/admin/jukebox/test?depuis=jukebox"}>Ouvrir le mode test</Link></p>}
      </header>
      {test && <div className="jb-test-controls">
        <button className="button" type="button" onClick={()=>setProposal("new")}>
          {testTracks.length ? "Changer de morceau" : "Choisir un morceau Deezer"}
        </button>
        <label>Scénario simulé
          <select value={scenario} onChange={event=>changeTestScenario(event.target.value as TestScenario)}>
            {(Object.keys(testScenarios) as TestScenario[]).map(value=><option key={value} value={value}>{testScenarios[value]}</option>)}
          </select>
        </label>
        {active?.track && <button className="button button--dark" type="button"
          onClick={()=>changeTestReview(active.track!.id,"sample")}>Ajouter un verdict fictif</button>}
      </div>}
      <nav className="sheet-tabs" aria-label="Le Jukebox">
        {tabs.map(item=><button type="button" key={item.id} className={tab===item.id?"active":undefined} aria-pressed={tab===item.id} onClick={()=>go(item.id)}>{item.label}</button>)}
      </nav>
      {message && <p className="note jb-message" role="status">{message}</p>}
      {!data && <p>{message?<button className="button button--dark" type="button" onClick={()=>void refresh()}>Réessayer</button>:"Ouverture du Jukebox…"}</p>}

      {data && displayed && <TrackFeature key={`${displayed.id}-${displayed.track?.id}-${test ? replay : ""}`} entry={displayed} now={data.now} result={activeResult}
        avatarBase={avatarBase} onCopyLink={!admin&&!test}/>}
      {data && shown && (admin || (Date.parse(shown.start)<=Date.parse(data.now) && shown.state==="booked")) && <>
        <Verdicts key={shown.id} detail={shown} avatarBase={avatarBase} admin={admin} onChange={refreshCurrent}
          onTestReview={test && shown.track ? (action,fields)=>changeTestReview(shown.track!.id,action,fields) : undefined} />
        {admin && <section className="jb-panel"><h3>Envois et journal</h3>
          <p>{Object.entries(shown.deliveries??{}).map(([state,count])=>`${count} ${deliveryLabels[state]??state}`).join(" · ") || "Aucun envoi enregistré."}</p>
          <ul>{shown.audit?.map((row,index)=><li key={index}>{formatJukeboxDate(row.at)} · {auditLabels[row.action]??row.action} · {row.actor.name}{row.detail.reason?` · ${row.detail.reason}`:""}</li>)}</ul>
          {shown.state==="booked" && Date.parse(shown.start)<=Date.parse(data.now) &&
            <button type="button" className="button button--dark" disabled={actionBusy} onClick={()=>void mutation("withdraw",shown)}>Retirer le morceau</button>}
        </section>}
      </>}
      {detailError && viewId && <p role="status">{detailError} <button type="button" className="button button--dark" onClick={()=>void refreshDetail()}>Réessayer</button></p>}
      {selectedId && <button className="button button--dark jb-back" type="button" onClick={()=>{setSelectedId(null);setDetailError("");}}>Revenir à la liste</button>}

      {data && !selectedId && tab==="air" && <>
        {!active && <section className="jb-idle jb-panel">
          <div className="jb-idle__vinyl" aria-hidden="true" />
          <div><h2>{data.sunday?"La pause du dimanche":"Le plateau est libre"}</h2>
            <p>{data.sunday?"Le bilan reprend les titres diffusés cette semaine.":"Les morceaux se révèlent au début de leur créneau."}</p>
            {data.sunday && (sundayRank.length
              ? <>{sundayHasTie && <p>Les moyennes identiques sont ex æquo.</p>}
                {!sundayRank.some(row=>winning.has(row.id)) && <p>Aucune distinction cette semaine.</p>}
                <TrackList results={sundayRank} onOpen={open} winners={winning}/></>
              : <p>Aucun morceau diffusé cette semaine.</p>)}
          </div>
        </section>}
        <section className="jb-panel jb-programme">
          <header className="jb-programme__header"><div><h2>Programmation</h2>
            {data.nextSlot?<p>Première place accessible · {formatJukeboxDate(data.nextSlot)}</p>:<p>
              {data.unavailable==="reserved"?"Tu as déjà un morceau réservé ou diffusé sur cette période.":"Tous les créneaux suivants sont pris."}
              {" "}Prochaine ouverture possible dans <Countdown key={data.nextOpening} until={data.nextOpening} initial={data.now} />, si aucune place ne se libère avant.
            </p>}
          </div>
            {!test && <button className="button" type="button" disabled={!data.nextSlot} onClick={()=>setProposal("new")}>Proposer un morceau</button>}
            {admin && <button className="button button--dark" type="button" disabled={actionBusy} onClick={()=>void mutation("compact")}>Réorganiser les créneaux futurs</button>}
          </header>
          {admin && <p className="jb-muted">Après une annulation, les réservations avancent dans l’ordre. Si le déplacement crée deux propositions du même membre sur une semaine, le créneau reste libre.</p>}
          {Array.from(new Set(data.schedule.map(slot=>slot.week))).map(week=><div key={week} className="jb-week">
            <h3>Semaine du {formatJukeboxDate(week,false)}</h3>
            <div className="jb-slots">{data.schedule.filter(slot=>slot.week===week).map(slot=><article key={slot.slot} className="next-draw-card jb-slot">
              <strong>{formatJukeboxDate(slot.slot)}</strong><small>{slotLabels[slot.status]}</small>
              {slot.owner && <Avatar person={slot.owner} base={avatarBase} />}
              {slot.entry?.track && <span>{slot.entry.track.title} · {slot.entry.track.artist}</span>}
              {slot.entry && (admin||slot.status!=="reserved") && <button className="button button--dark" type="button" onClick={()=>open(slot.entry!.id)}>Voir la fiche</button>}
              {slot.entry && slot.status==="reserved" && (slot.entry.own||admin) && <div className="jb-inks">
                <button className="button button--dark" type="button" onClick={()=>setProposal(slot.entry)}>Modifier</button>
                <button className="button button--dark" type="button" disabled={actionBusy} onClick={()=>void mutation("cancel",slot.entry!)}>Annuler</button>
              </div>}
            </article>)}</div>
          </div>)}
        </section>
      </>}

      {data && !selectedId && tab==="history" && <section className="jb-panel">
        <h2>Historique</h2>
        <div className="filter-bar jb-filters">
          <label>Titre ou artiste<input type="search" value={search} onChange={event=>{setSearch(event.target.value);setHistoryPage(0);}} /></label>
          <label>Semaine<select value={weekFilter} onChange={event=>{setWeekFilter(event.target.value);setHistoryPage(0);}}>
            <option value="">Toutes</option>{weeks.map(week=><option key={week} value={week}>{formatJukeboxDate(week,false)}</option>)}
          </select></label>
          <label>Date<input type="date" value={dateFilter} onChange={event=>{setDateFilter(event.target.value);setHistoryPage(0);}} /></label>
          <label>Proposé par<select value={ownerFilter} onChange={event=>{setOwnerFilter(event.target.value);setHistoryPage(0);}}>
            <option value="">Tous</option>{[...owners].map(([handle,name])=><option key={handle} value={handle}>{name}</option>)}
          </select></label>
          <label>Note<select value={noteFilter} onChange={event=>{setNoteFilter(event.target.value);setHistoryPage(0);}}>
            <option value="">Toutes</option><option value="4">4 et plus</option><option value="5">5/5</option><option value="none">Sans verdict</option>
          </select></label>
          <label>Distinction<select value={awardFilter} onChange={event=>{setAwardFilter(event.target.value as Award|"");setHistoryPage(0);}}>
            <option value="">Toutes</option>{awardKeys.map(key=><option key={key} value={key}>{awards[key]}</option>)}
          </select></label>
        </div>
        {!found.length?<p>Aucun morceau à afficher.</p>:<TrackList results={found.slice(historyPage*18,(historyPage+1)*18)} onOpen={open} winners={winning}/>}
        {found.length>18 && <div className="jb-inks">
          <button type="button" className="button button--dark" disabled={!historyPage} onClick={()=>setHistoryPage(p=>p-1)}>Précédent</button>
          <button type="button" className="button button--dark" disabled={(historyPage+1)*18>=found.length} onClick={()=>setHistoryPage(p=>p+1)}>Suivant</button>
        </div>}
      </section>}

      {data && !selectedId && tab==="charts" && <section className="jb-panel">
        <h2>Palmarès du Jukebox</h2>
        <label>Période<select value={chartWeek} onChange={event=>setChartWeek(event.target.value)}>
          <option value="">Toutes les semaines</option>{[...new Set(finished.filter(row=>row.week!==data.week||data.sunday).map(row=>row.week))].map(week=><option key={week} value={week}>Semaine du {formatJukeboxDate(week,false)}</option>)}
        </select></label>
        <p>{scoped.length} morceau{scoped.length===1?"":"x"} · {voteTotal} verdict{voteTotal===1?"":"s"} · {voteTotal?`Moyenne ${(totalScore/voteTotal).toLocaleString("fr-FR",{maximumFractionDigits:2})}/5`:"Aucune moyenne"}</p>
        {awardKeys.map(key=><section className="jb-award" key={key}><h3>{!chartWeek&&key==="weekly"?"Meilleure moyenne":awards[key]}</h3>
          {key==="favorite"&&<p className="jb-muted">Classé par nombre de verdicts.</p>}
          {leaders[key].length ? <>
            {leaders[key].length>1&&key!=="perfect"&&<p>Ex æquo</p>}
            <TrackList results={leaders[key]} onOpen={open} winners={winning}/>
          </> : <p>Aucune distinction pour cette période.</p>}
        </section>)}
      </section>}
      {data && proposal && <JukeboxProposal entry={proposal==="new"?undefined:proposal} nextSlot={data.nextSlot} admin={admin}
        onClose={()=>setProposal(null)} onSaved={refreshCurrent} onPreview={test ? chooseTestTrack : undefined}/>}
  </main>;
}
