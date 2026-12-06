"use client";

/* eslint-disable @next/next/no-img-element -- Deezer hosts the covers and audio excerpts. */
import Link from "next/link";
import { useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type CSSProperties } from "react";
import { awardKeys,awards,durationLabel,formatJukeboxDate,formatJukeboxTime,formatJukeboxWeek,jukeboxCalendarDay,jukeboxDistinctions,visibleJukeboxTrack,
  type Award,type JukeboxData,type JukeboxDetail,type JukeboxEntry,type JukeboxPerson,type JukeboxResult,type JukeboxTrack,type PublicJukeboxBroadcast,type PublicJukeboxData,type PublicJukeboxTrack } from "@/lib/jukebox";
import { acceleratedBroadcastMs, acceleratedWeekSnapshot, editAcceleratedReview, editTestReview, finishAcceleratedTransition,
  generateSundayReviews, simulateJukebox, startAcceleratedWeek, sundaySlots, testJukeboxDetail, testScenarios, tickAcceleratedWeek,
  type AcceleratedWeek, type TestReviews, type TestScenario } from "@/lib/jukebox-simulation";
import { jukeboxDisc } from "@/lib/jukebox-appearance";
import { jukeboxVisualTheme, surfaceTextureProps, type JukeboxVisualTheme } from "@/lib/jukebox-visual-theme";
import { jukeboxTestModeEnabled } from "@/lib/jukebox-test-mode";
import { clearSiteNavigationAnchor, useSiteNavigationAnchor, useSiteNavigationScroll } from "@/components/site-navigation-anchor";
import { jukeboxSections } from "@/lib/site-navigation";
import { JukeboxSundayTest } from "@/components/jukebox-sunday-test";
import { useCloseMusicPlayer } from "@/components/music-player";
import { JukeboxPreview } from "@/components/jukebox-preview";
import { preloadJukeboxTracks, useJukeboxDetailAppearance, useJukeboxReveal, useJukeboxSundayReveal } from "@/components/jukebox-reveal";
import { JukeboxAwardArt } from "@/components/jukebox-award-art";
import { clearClosedReviewDrafts, ReviewDraftNotice, ReviewDraftProvider, useReviewDraft, useReviewDraftMember } from "@/components/review-drafts";
import { closedJukeboxDraftTargets } from "@/lib/review-drafts";
import { RatingDisplay } from "@/components/rating-display";
import { JukeboxProposal,jukeboxRequest } from "@/components/jukebox-proposal";

type Tab = "air" | "history" | "charts";
const tabs: {id:Tab;label:string}[] = [{id:"air",label:"En diffusion"},{id:"history",label:"Historique"},{id:"charts",label:"Palmarès"}];
const deliveryLabels: Record<string,string> = {pending:"en file",processing:"en cours",accepted:"acceptés",temporary:"à réessayer",failed:"échoués",cancelled:"annulés",uncertain:"incertains"};
const auditLabels: Record<string,string> = {reserve:"Réservation",replace:"Remplacement",note:"Présentation modifiée",cancel:"Annulation",withdraw:"Retrait de la diffusion",move:"Créneau avancé",moderate:"Verdict retiré"};
const ratingText = (value: number | null,count: number) => value === null
  ? "Aucun verdict"
  : `${value.toLocaleString("fr-FR",{maximumFractionDigits:2})}/5 · ${count} verdict${count===1?"":"s"}`;
const deezerUrl = (id: number) => `https://www.deezer.com/track/${id}`;

function Avatar({ person,base,handle=false }: {person:JukeboxPerson;base:string;handle?:boolean}) {
  const avatar = person.avatarPath && base ? base.replace(/\/$/,"") + "/" + person.avatarPath.split("/").map(encodeURIComponent).join("/") : null;
  return <span className="jb-person">
    {avatar ? <img src={avatar} alt="" width={28} height={28} /> : <span aria-hidden="true">{person.name.slice(0,1)}</span>}
    {person.username ? <Link href={`/membres/${encodeURIComponent(person.username)}`}>{handle ? "@"+person.username : person.name}</Link> : person.name}
  </span>;
}

function Countdown({ until, initial, virtual = false }: {until:string;initial:string;virtual?:boolean}) {
  const [offset,setOffset] = useState(0);
  useEffect(() => {
    if (virtual) return;
    const start = Date.now();
    const timer = window.setInterval(()=>setOffset(Date.now()-start),1000);
    return ()=>window.clearInterval(timer);
  },[until,initial,virtual]);
  const total = Math.max(0,Math.floor((new Date(until).getTime()-new Date(initial).getTime()-offset)/1000));
  const days = Math.floor(total/86400);
  const hours = Math.floor(total/3600)%24;
  const minutes = Math.floor(total/60)%60;
  return <span className="jb-countdown">{days > 0 ? `${days} j ` : ""}{hours} h {String(minutes).padStart(2,"0")} min {String(total%60).padStart(2,"0")} s</span>;
}

function Cover({ track,small=false }: {track:Pick<JukeboxTrack, "title" | "cover"> | null;small?:boolean}) {
  const [broken,setBroken]=useState(false);
  return track?.cover && !broken ? <img className="jb-cover" src={track.cover} loading={small?"lazy":undefined} alt={`Pochette de ${track.title}`} onError={()=>setBroken(true)} />
    : <span className="jb-cover jb-cover--empty" aria-hidden="true">◉</span>;
}

const atmosphereShell = ["surface","reader","shell","text","muted","border","accent","alternate","title","artist","shadow","focus","onAccent","signature"] as const;
const atmosphereBackdrop = ["base","glow","edge","halo","flare"] as const;

function JukeboxAtmosphere({ visualTheme, archive }: { visualTheme: JukeboxVisualTheme; archive: boolean }) {
  const stage=useRef<HTMLDivElement>(null);
  const first=useRef<HTMLDivElement>(null);
  const second=useRef<HTMLDivElement>(null);
  const current=useRef<HTMLDivElement | null>(null);
  const transition=useRef<Animation | null>(null);
  const paintedTheme=useRef<JukeboxVisualTheme | null>(null);

  useLayoutEffect(() => {
    const body=document.body;
    return () => {
      transition.current?.cancel();
      paintedTheme.current=null;
      body.removeAttribute("data-jb-atmosphere");
      for (const color of atmosphereShell) body.style.removeProperty("--jb-scene-" + color);
    };
  },[]);

  useLayoutEffect(() => {
    const host=stage.current;
    const body=document.body;
    if (!host) return;
    if (visualTheme===paintedTheme.current) return;
    paintedTheme.current=visualTheme;
    const theme=visualTheme.colors;
    if (!theme) {
      transition.current?.cancel();
      transition.current=null;
      host.dataset.active="false";
      body.removeAttribute("data-jb-atmosphere");
      for (const color of atmosphereShell) body.style.removeProperty("--jb-scene-" + color);
      return;
    }

    const outgoing=current.current;
    const incoming=outgoing===first.current ? second.current : first.current;
    if (!incoming) return;
    const visible=host.dataset.active==="true";
    transition.current?.cancel();
    for (const color of atmosphereBackdrop) incoming.style.setProperty("--jb-decor-" + color,theme[color]);
    for (const [name,value] of Object.entries(visualTheme.backdrop)) incoming.style.setProperty(name,value);
    for (const color of atmosphereShell) body.style.setProperty("--jb-scene-" + color,theme[color]);

    incoming.dataset.current="true";
    if (outgoing) {
      outgoing.dataset.current="false";
      outgoing.dataset.visible="true";
    }
    incoming.dataset.visible="true";
    current.current=incoming;
    body.dataset.jbAtmosphere=theme.dark ? "dark" : "light";
    host.dataset.active="true";

    if (visible && outgoing && typeof incoming.animate==="function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const duration=archive ? visualTheme.motion.detail : visualTheme.motion.backdropFade;
      const fade=incoming.animate([{opacity:0},{opacity:1}],{duration,easing:visualTheme.motion.ease});
      transition.current=fade;
      fade.onfinish=()=>{
        if (transition.current!==fade) return;
        outgoing.dataset.visible="false";
        transition.current=null;
      };
    } else if (outgoing) {
      outgoing.dataset.visible="false";
    }
  },[archive,visualTheme]);

  return <div ref={stage} className="jb-atmosphere" aria-hidden="true">
    <div ref={first} className="jb-atmosphere__layer" />
    <div ref={second} className="jb-atmosphere__layer" />
  </div>;
}

function TrackPlayer({ track, enabled, test, publicPlayback, onPlayingChange, theme }: {track:PublicJukeboxTrack; enabled:boolean; test:boolean; publicPlayback:boolean; onPlayingChange:(playing:boolean)=>void; theme:JukeboxVisualTheme}) {
  const query = encodeURIComponent(`${track.title} ${track.artist}`);
  return <>
    <JukeboxPreview key={`${track.id}:${track.preview ?? ""}`} trackId={track.id} source={track.preview} enabled={enabled} test={test} publicPlayback={publicPlayback} onPlayingChange={onPlayingChange} texture={surfaceTextureProps(theme,"reader")} />
    <div className="jb-platforms">
      <a className="button jb-platform" data-platform="deezer" href={deezerUrl(track.id)} target="_blank" rel="noreferrer">Écouter sur Deezer ↗</a>
      <a className="button jb-platform" data-platform="spotify" href={`https://open.spotify.com/search/${query}`} target="_blank" rel="noreferrer">Chercher sur Spotify ↗</a>
      <a className="button jb-platform" data-platform="youtube" href={`https://www.youtube.com/results?search_query=${query}`} target="_blank" rel="noreferrer">Chercher sur YouTube ↗</a>
    </div>
  </>;
}

type TrackFeatureProps = {
  now:string; label?:string; theme:JukeboxVisualTheme;
} & (
  | { entry:JukeboxEntry; broadcast?:never; result?:JukeboxResult; avatarBase:string; onCopyLink?:boolean;
      visualOnly?:boolean; distinctions?:string[]; test:boolean; virtual?:boolean }
  | { broadcast:PublicJukeboxBroadcast; entry?:never; result?:never; avatarBase?:never; onCopyLink?:never;
      visualOnly?:never; distinctions?:never; test?:never; virtual?:never }
);

function TrackFeature({ entry, broadcast, now, result, avatarBase, onCopyLink, visualOnly, distinctions, label, test, theme, virtual }: TrackFeatureProps) {
  const track=broadcast?.track ?? entry?.track;
  const [playing,setPlaying]=useState(false);
  if (!track && entry) return <section className="jb-panel"><h2>Morceau retiré</h2><p>{formatJukeboxDate(entry.slot)}</p></section>;
  if (!track) return null;
  const end = broadcast?.end ?? entry?.end ?? now;
  const active = Boolean(broadcast) || Boolean(entry && Date.parse(now)>=Date.parse(entry.start) && Date.parse(now)<Date.parse(end));
  const disc=jukeboxDisc(track.year);
  const duration=durationLabel(track.duration);
  const discStyle={ "--jb-disc-label":label } as CSSProperties;
  return <section className="jb-feature" {...surfaceTextureProps(theme,"feature")} inert={visualOnly} data-playing={playing && !visualOnly}>
    <div className="jb-sleeve">
      {disc && <div className="jb-disc" data-disc={disc} data-playing={playing && !visualOnly} style={discStyle} aria-hidden="true">
        <div className="jb-disc__face" />
      </div>}
      <div className="cover-frame"><Cover track={track} /></div>
    </div>
    <div className="jb-feature__copy">
      <header className="jb-track-heading" {...surfaceTextureProps(theme,"information")}>
        <p className="eyebrow">{active ? "En diffusion" : entry && formatJukeboxDate(entry.slot)}</p>
        <h2 tabIndex={-1}>{track.title}</h2><p className="jb-artist">{track.artist}</p>
        <dl className="jb-track-meta">
          {track.album && <div><dt>Album</dt><dd>{track.album}</dd></div>}
          <div><dt>Année</dt><dd>{track.year ?? "Inconnue"}</dd></div>
          {duration && <div><dt>Durée</dt><dd>{duration}</dd></div>}
          {entry && <div className="jb-track-meta__proposer"><dt>Proposé par</dt><dd><Avatar person={entry.owner} base={avatarBase ?? ""} handle /></dd></div>}
        </dl>
      </header>
      {!!distinctions?.length && <p className="jb-muted jb-distinctions">{distinctions.join(" · ")}</p>}
      {entry?.note && <blockquote>{entry.note}</blockquote>}
      <div className="jb-track-status">
        {entry && <span className={result?.count ? "rating" : "rating rating--pending"}>{ratingText(result?.average ?? null,result?.count ?? 0)}</span>}
        {active ? <div><small>Fin de diffusion</small><time dateTime={end}>{formatJukeboxTime(end)}</time>
          <Countdown key={broadcast ? end + now : end} until={end} initial={now} virtual={virtual} /></div>
          : entry && <p>Du {formatJukeboxDate(entry.slot)} au {formatJukeboxDate(entry.end)}</p>}
      </div>
      <TrackPlayer track={track} enabled={!visualOnly} test={Boolean(test)} publicPlayback={Boolean(broadcast)} onPlayingChange={setPlaying} theme={theme}/>
      {entry && onCopyLink && <Link className="text-link" href={`/jukebox?morceau=${entry.id}`}>Lien vers ce morceau</Link>}
    </div>
  </section>;
}

function IdlePlateau({ publicView = false }: { publicView?: boolean }) {
  return <section className="jb-idle jb-panel">
    <div className="jb-idle__record" data-morph="true" aria-hidden="true">
      <span className="jb-disc__face" data-disc="vinyl" />
      <span className="jb-disc__face" data-disc="cd" />
    </div>
    <div><h2>Le plateau est libre</h2>
      {!publicView && <p>Les morceaux se révèlent au début de leur créneau.</p>}
    </div>
  </section>;
}

export function PublicJukebox({ initial }: { initial: PublicJukeboxData | null }) {
  const [snapshot, setSnapshot] = useState(initial);
  const closePlayer = useCloseMusicPlayer();
  useLayoutEffect(() => closePlayer?.(), [closePlayer]);

  useEffect(() => {
    const controller = new AbortController();
    let refreshTimer: number | undefined;
    let expiryTimer: number | undefined;
    let fetching = false;
    const armExpiry = (data: PublicJukeboxData | null, delay = 0) => {
      window.clearTimeout(expiryTimer);
      if (!data?.broadcast) return;
      const end = data.broadcast.end;
      const duration = Date.parse(end) - Date.parse(data.now) - delay;
      expiryTimer = window.setTimeout(() => {
        setSnapshot(current => current?.broadcast?.end === end
          ? { now: end, broadcast: null } : current);
        void refresh();
      }, Math.max(0, duration));
    };
    async function refresh() {
      if (fetching || controller.signal.aborted || document.hidden) return;
      fetching = true;
      window.clearTimeout(refreshTimer);
      const started = performance.now();
      try {
        const response = await fetch("/api/jukebox/en-diffusion", { cache: "no-store", signal: controller.signal });
        if (response.ok && !controller.signal.aborted) {
          const data = await response.json() as PublicJukeboxData;
          if (!controller.signal.aborted) {
            setSnapshot(data);
            armExpiry(data, performance.now() - started);
          }
        }
      } catch { /* The current broadcast still expires at its known deadline. */ }
      finally {
        fetching = false;
        if (!controller.signal.aborted) refreshTimer = window.setTimeout(refresh, 60_000);
      }
    }
    const visible = () => { if (!document.hidden) void refresh(); };
    const initialAge = initial ? Math.max(0, Date.now() - Date.parse(initial.now)) : 0;
    armExpiry(initial, initialAge);
    refreshTimer = window.setTimeout(refresh, initialAge > 5_000 ? 0 : initial ? 60_000 : 3_000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      controller.abort();
      window.clearTimeout(refreshTimer);
      window.clearTimeout(expiryTimer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [initial]);

  const broadcast = snapshot?.broadcast;
  const track = broadcast?.track;
  const theme = useMemo(() => jukeboxVisualTheme(track?.palette, track?.id), [track]);
  return <>
    <header className="site-header"><div className="site-header__inner jb-public-nav">
      <Link href="/jukebox" className="logo" prefetch={false}>DOL <i>ZIKLUB</i></Link>
      <Link href="/connexion" className="text-link" prefetch={false}>Se connecter</Link>
    </div></header>
    <main className="page jukebox-page jukebox-page--public" id={jukeboxSections.air} data-tone={theme.family} data-transition="arrival"
      data-reveal-phase={broadcast ? "incoming" : "done"} style={theme.vars as CSSProperties}>
      <JukeboxAtmosphere visualTheme={theme} archive={false} />
      <header className="jb-page-heading">
        <p className="eyebrow">DOL ZIKLUB</p>
        <h1><span className="jb-signature-prefix">Le</span>{" "}<span className="jb-signature" data-ornament={theme.decorations.signature}>
          <span className="jb-signature__text">Jukebox</span></span></h1>
      </header>
      {broadcast && snapshot ? <TrackFeature key={broadcast.track.id} broadcast={broadcast} now={snapshot.now}
        theme={theme} label={theme.colors?.label} /> : snapshot ? <IdlePlateau publicView />
        : <p className="jb-panel" role="status">La diffusion est momentanément indisponible.</p>}
    </main>
  </>;
}

type ReviewAction = "saveReview" | "deleteReview" | "moderate";
type ReviewFields = { rating?: number; comment?: string; verdict?: string; reason?: string };

function Verdicts({ detail, avatarBase, admin, onChange, onTestReview, theme }: {
  theme:JukeboxVisualTheme; detail: JukeboxDetail; avatarBase: string; admin: boolean; onChange: () => Promise<void>;
  onTestReview?: (action: Exclude<ReviewAction, "moderate">, fields: ReviewFields) => void;
}) {
  const own=detail.reviews.find(review=>review.own && !review.hidden);
  const owner = useReviewDraftMember();
  const draft = useReviewDraft({ target: detail.canReview && !onTestReview && !admin ? { family: "jukebox", id: detail.id } : null,
    mode: own ? "edit" : "new", fields: { rating: own ? String(own.rating) : "", comment: own?.comment ?? "" },
    version: own?.id,
    check: owner && !onTestReview ? async () => {
      const current = await jukeboxRequest<JukeboxDetail>(`?id=${encodeURIComponent(detail.id)}`);
      if (!current.canReview) throw new Error("Verdicts clôturés ou indisponibles.");
      const published = current.reviews.find(review => review.own && !review.hidden);
      return { fields: { rating: published ? String(published.rating) : "", comment: published?.comment ?? "" }, version: published?.id };
    } : undefined,
  });
  const { rating, comment } = draft.fields;
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const act = async (action: ReviewAction, extra: ReviewFields = {}) => {
    if (busy) return;
    setBusy(true);setMessage("");
    try {
      const submission = action === "saveReview" ? await draft.prepare() : null;
      if (action === "saveReview" && !submission) return;
      const fields = submission ? { ...extra, rating: Number(submission.fields.rating), comment: submission.fields.comment } : extra;
      if (onTestReview) {
        if (action === "moderate") return;
        onTestReview(action, fields);
      } else {
        const result = await jukeboxRequest<{ ok: boolean }>("",{action,id:detail.id,...fields});
        if (!result?.ok) throw new Error("Publication du verdict non confirmée.");
        submission?.onPublished();
      }
      if (action==="deleteReview" && onTestReview) { draft.update("rating", ""); draft.update("comment", ""); }
      if (!onTestReview) await onChange();
      setMessage(action==="saveReview"
        ? (onTestReview ? "Verdict simulé." : "Verdict enregistré.")
        : "Verdict retiré.");
    } catch (reason) {setMessage(reason instanceof Error ? reason.message : "Le verdict n’a pas pu être enregistré.");}
    finally {setBusy(false);}
  };
  return <section className="jb-panel jb-verdicts" {...surfaceTextureProps(theme,"verdicts")}>
    <h3>Verdicts</h3>
    {detail.canReview && <form onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) draft.flush(); }} onSubmit={event=>{event.preventDefault();void act("saveReview",{rating:Number(rating),comment});}}>
      <label>Ta note sur 5 <select required value={rating} disabled={!draft.ready || busy} onChange={event=>draft.update("rating",event.target.value)}>
        <option value="">Choisir une note</option>
        {Array.from({length:11},(_,index)=><option key={index} value={index/2}>{String(index/2).replace(".",",")}</option>)}
      </select></label>
      <label>Ton avis <textarea rows={3} required maxLength={4000} value={comment} disabled={!draft.ready || busy} onChange={event=>draft.update("comment",event.target.value)} /></label>
      <button type="submit" className="button" disabled={busy || !draft.ready || draft.status === "conflict" || draft.status === "changed" || !comment.trim() || rating===""}>Enregistrer mon verdict</button>
      {own && <button type="button" className="button button--dark" disabled={busy} onClick={()=>{
        if(window.confirm("Supprimer ton verdict ?"))void act("deleteReview");
      }}>Supprimer mon verdict</button>}
      {!busy && <ReviewDraftNotice draft={draft} />}
    </form>}
    {detail.ownHidden && <p>Ton verdict a été retiré par la modération.</p>}
    {message && <p role="status">{message}</p>}
    {!detail.reviews.length && <p>Aucun verdict.</p>}
    {detail.reviews.map(review=><article className="jb-review" key={review.id}>
      <header><Avatar person={review.author} base={avatarBase}/><RatingDisplay rating={review.rating}/>
        {"at" in review && typeof review.at === "string" && <small><time dateTime={review.at}>{formatJukeboxTime(review.at)}</time></small>}
      </header>
      <p>{review.comment}</p>
      {review.hidden && <small>Retiré de la vue des membres</small>}
      {admin && !review.hidden && <button className="button button--dark" type="button" disabled={busy} onClick={()=>{
        const reason=window.prompt("Motif du retrait de ce verdict");
        if(reason?.trim() && window.confirm("Retirer ce verdict du palmarès et de la vue des membres ?")) void act("moderate",{verdict:review.id,reason});
      }}>Retirer le verdict</button>}
    </article>)}
  </section>;
}

function TrackList({ results,onOpen,winners,showOwner }: {results:JukeboxResult[];onOpen:(id:string)=>void;winners?:Map<string,string[]>;showOwner?:boolean}) {
  return <div className="jb-gallery">
    {results.map(entry=><article className="jb-tile" key={entry.id}>
      <button type="button" onClick={()=>onOpen(entry.id)}>
        <span className="cover-frame"><Cover key={entry.track?.id} track={entry.track}/></span>
        <span className="eyebrow">{formatJukeboxDate(entry.slot)}</span>
        <b>{entry.track?.title ?? "Morceau retiré"}</b>
        <span>{entry.track?.artist}</span>
        {showOwner && <small>Proposé par {entry.owner.name}</small>}
        <small>{ratingText(entry.average,entry.count)}</small>
        {!!winners?.get(entry.id)?.length && <small>{winners.get(entry.id)?.join(" · ")}</small>}
      </button>
    </article>)}
  </div>;
}

const slotStates = {
  free: {label:"Libre · réservable",icon:"+"},
  reserved: {label:"Réservé",icon:"◈"},
  expired: {label:"Passé · sans diffusion",icon:"–"},
  active: {label:"En diffusion",icon:"▶"},
  ended: {label:"Terminé",icon:"✓"},
  withdrawn: {label:"Retiré",icon:"×"},
};

function CalendarIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-14 4h3m4 0h3m-10 4h3" />
  </svg>;
}

function ProposalUnavailable({ reason }: { reason: string }) {
  const id=useId();
  const [hover,setHover]=useState(false);
  const [focus,setFocus]=useState(false);
  const [pinned,setPinned]=useState(false);
  const [dismissed,setDismissed]=useState(false);
  const visible=!dismissed&&(hover||focus||pinned);

  return <div className="jb-proposal-unavailable" data-dismissed={dismissed} onMouseEnter={()=>{setHover(true);setDismissed(false);}}
    onMouseLeave={()=>setHover(false)} onKeyDown={event=>{
      if(event.key==="Escape" && visible){setPinned(false);setDismissed(true);event.stopPropagation();}
    }}>
    <button className="button jb-proposal-action" type="button" disabled aria-describedby={id}>Proposer un morceau</button>
    <button className="jb-proposal-help" type="button" aria-label="Pourquoi la proposition est indisponible ?"
      aria-describedby={id} aria-expanded={visible}
      onFocus={()=>{setFocus(true);setDismissed(false);}}
      onBlur={()=>{setFocus(false);setPinned(false);}}
      onClick={()=>{setPinned(!pinned);setDismissed(pinned);}}>?</button>
    <span className="jb-proposal-tooltip" id={id} role="tooltip" data-visible={visible}>{reason}</span>
  </div>;
}

function Programme({ data, admin, test, avatarBase, actionBusy, onPropose, onOpen, onMutation, theme, virtual, detailLocked }: {
  theme:JukeboxVisualTheme;
  data:JukeboxData; admin:boolean; test:boolean; avatarBase:string; actionBusy:boolean; virtual?:boolean; detailLocked?:boolean;
  onPropose:(entry:JukeboxEntry|"new")=>void; onOpen:(id:string)=>void;
  onMutation:(action:string,entry?:JukeboxEntry)=>Promise<void>;
}) {
  const reason=data.unavailable==="reserved"
    ? "Tu as déjà un morceau réservé ou diffusé sur cette période."
    : "Tous les prochains créneaux sont réservés.";
  const weeks=[...new Set(data.schedule.map(slot=>slot.week))];
  const next=data.schedule.find(slot=>slot.slot===data.nextSlot);

  return <section className="jb-panel jb-programme" {...surfaceTextureProps(theme,"programme")} aria-labelledby="jb-programme-title">
    <header className="jb-programme__header">
      <h2 id={jukeboxSections.programme}><CalendarIcon /> Programmation</h2>
      {!test && <div className="jb-programme__actions">
        {admin && <button className="button button--dark" type="button" disabled={actionBusy}
          onClick={()=>void onMutation("compact")}>Réorganiser les créneaux futurs</button>}
        {data.nextSlot
          ? <button className="button jb-proposal-action" type="button" onClick={()=>onPropose("new")}>Proposer un morceau</button>
          : <ProposalUnavailable reason={reason}/>}
      </div>}
      {data.nextSlot ? <p>Prochain créneau accessible <strong>{next ? formatJukeboxTime(next.start) : formatJukeboxDate(data.nextSlot)+" à 00 h"}</strong></p>
        : <p>{reason}</p>}
    </header>
    {!data.nextSlot && <p className="jb-programme-opening">
      Prochaine ouverture possible le <strong>{formatJukeboxTime(data.nextOpening)}</strong>
      {" · "}<Countdown key={data.nextOpening} until={data.nextOpening} initial={data.now} virtual={virtual}/>.
      {data.unavailable==="full" ? " Une annulation peut libérer une place avant." : " L’accès dépend des places encore libres."}
    </p>}
    {admin && <p className="jb-muted">Après une annulation, les réservations avancent dans l’ordre. Si le déplacement crée deux propositions du même membre sur une semaine, le créneau reste libre.</p>}
    {weeks.map(week=><div key={week} className="jb-week">
      <header className="jb-week__heading">
        <h3>{week===data.week?"Cette semaine":"Semaine prochaine"}</h3>
        <p>{formatJukeboxWeek(week)}</p>
      </header>
      <div className="jb-slots">{data.schedule.filter(slot=>slot.week===week).map(slot=>{
        const date=jukeboxCalendarDay(slot.slot);
        const state=slotStates[slot.status];
        const entry=slot.entry;
        const track=visibleJukeboxTrack(slot,admin);
        const mystery=slot.status==="reserved"&&!track;
        return <article key={slot.slot} className="next-draw-card jb-slot" data-status={slot.status}>
          <div className="jb-slot__heading">
            <time dateTime={slot.slot}><span>{date.weekday}</span><strong>{date.day}</strong> {date.month}</time>
            <small className="jb-slot__status"><span aria-hidden="true">{state.icon}</span>{state.label}</small>
          </div>
          {(track || mystery || slot.owner) && <div className="jb-slot__body">
            <div className="jb-slot__copy">
              {track && <><strong>{track.title}</strong><span>{track.artist}</span></>}
              {mystery && <strong>Morceau mystère</strong>}
              {slot.owner && <Avatar person={slot.owner} base={avatarBase} handle/>}
            </div>
            {(track || mystery) && <div className="jb-slot__cover">
              {mystery
                ? <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
                    <circle cx="32" cy="32" r="24"/><circle cx="32" cy="32" r="19"/><circle cx="32" cy="32" r="14"/>
                    <path d="M27 29v-3a5 5 0 0 1 10 0v3" /><rect x="24" y="29" width="16" height="13" rx="2" fill="var(--jb-mystery-paper)"/><path d="M32 34v3"/>
                  </svg> : <Cover key={track?.id} track={track} small/>}
            </div>}
          </div>}
          {entry && (admin||slot.status!=="reserved") && <button className="button button--dark jb-slot__action" type="button" disabled={detailLocked} onClick={()=>onOpen(entry.id)}>Voir la fiche</button>}
          {entry && slot.status==="reserved" && (entry.own||admin) && <div className="jb-inks jb-slot__actions">
            <button className="button button--dark" type="button" onClick={()=>onPropose(entry)}>Modifier</button>
            <button className="button button--dark" type="button" disabled={actionBusy} onClick={()=>void onMutation("cancel",entry)}>Annuler</button>
          </div>}
        </article>;
      })}</div>
    </div>)}
  </section>;
}

const awardDescriptions: Record<Award,string> = {
  weekly:"Le titre qui obtient la meilleure note moyenne.",
  favorite:"Le morceau qui a reçu le plus de verdicts.",
  divided:"Le titre sur lequel les notes divergent le plus.",
  agreed:"Le titre sur lequel les notes se rejoignent le plus.",
  perfect:"Les titres qui récoltent uniquement des 5 sur 5.",
};
const formatScore=(score:number)=>score.toLocaleString("fr-FR",{maximumFractionDigits:2});

const formatSpread = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function AwardCard({ award, results, total, votes, avatarBase, onOpen }: {
  award:Award;results:JukeboxResult[];total:number;votes:number;
  avatarBase:string;onOpen:(id:string)=>void;
}) {
  const empty=!total ? "À décerner" : !votes ? "En attente de verdicts" : award==="perfect"
    ? "Aucun 5/5 unanime" : "Il faut deux verdicts sur un même titre";
  return <section className="jb-award" data-award={award}>
    <header>
      <JukeboxAwardArt award={award}/>
      <div>
        <h3>{awards[award]}</h3>
        <p>{awardDescriptions[award]}</p>
      </div>
    </header>
    {!results.length ? <span className="jb-award__empty">{empty}</span> : <>
      {results.length>1&&award!=="perfect"&&<span className="jb-award__empty">Ex æquo</span>}
      <ul className="jb-award__winners">{results.map(entry=>{
        const dispersion = award === "divided" || award === "agreed";
        const verdictCount = entry.count === 1 ? "verdict" : "verdicts";
        const mean = entry.average === null ? null : formatScore(entry.average);
        const context = award === "favorite" ? mean && "Moyenne " + mean + "/5"
          : dispersion ? ratingText(entry.average, entry.count) : entry.count + " " + verdictCount;
        const spreadNote = entry.spread === 0 ? "Notes identiques"
          : award === "divided" ? "Notes les plus dispersées" : "Notes les plus proches";
        return <li className="jb-award__result" key={entry.id}>
          <span className="jb-award__cover"><Cover key={entry.track?.id} track={entry.track} small /></span>
          <div className="jb-award__identity">
            <button type="button" className="jb-award__track" onClick={()=>onOpen(entry.id)}>
              <strong>{entry.track?.title}</strong><span>{entry.track?.artist}</span>
            </button>
            <div className="jb-award__details">
              <Avatar person={entry.owner} base={avatarBase} />
              {context && <small>{context}</small>}
            </div>
          </div>
          <div className="jb-award__stat">
            {award === "favorite" ? <>
              <b>{entry.count}</b><span>{verdictCount}</span>
            </> : dispersion && entry.spread !== null ? <>
              <span>Écart-type</span><b>{formatSpread.format(entry.spread)}</b><small>{spreadNote}</small>
            </> : mean !== null && <>
              <span>{award === "perfect" ? "Unanime" : "Moyenne"}</span><b>{mean}<small>/5</small></b>
            </>}
          </div>
        </li>;
      })}</ul>
    </>}
  </section>;
}

function SundayRecap({ results, winners, avatarBase, onOpen, theme }: {
  theme:JukeboxVisualTheme;
  results: JukeboxResult[]; winners: Map<string, string[]>; avatarBase: string; onOpen: (id: string) => void;
}) {
  const awardsForWeek = jukeboxDistinctions(results);
  const votes = results.reduce((sum, entry) => sum + entry.count, 0);
  const hasTie = results.some((row, index) => row.average !== null && row.average === results[index+1]?.average);
  return <section className="jb-panel jb-sunday" id={jukeboxSections.recap} {...surfaceTextureProps(theme,"recap")} aria-labelledby="jb-sunday-title">
    <h2 id="jb-sunday-title" tabIndex={-1}>Bilan du dimanche</h2>
    {results.length ? <>
      {hasTie && <p>Les moyennes identiques sont ex æquo.</p>}
      <TrackList results={results} onOpen={onOpen} winners={winners} showOwner />
      <div className="jb-awards">{awardKeys.map(award => <AwardCard key={award} award={award}
        results={awardsForWeek[award]}
        total={results.length} votes={votes} avatarBase={avatarBase} onOpen={onOpen} />)}</div>
    </> : <p>Aucun morceau diffusé cette semaine.</p>}
  </section>;
}

type JukeboxProps = {
  memberId?: string; avatarBase: string; initialTrack?: string; admin?: boolean; canTest?: boolean; testExit?: "/jukebox" | "/admin/jukebox";
};

export function Jukebox(props: JukeboxProps) {
  return <ReviewDraftProvider memberId={props.memberId} disabled={Boolean(props.testExit || props.admin)}>
    <JukeboxContent {...props} />
  </ReviewDraftProvider>;
}

function JukeboxContent({ avatarBase,memberId,initialTrack,admin=false,canTest=false,testExit }: JukeboxProps) {
  const test = Boolean(testExit);
  const [tab,setTab]=useState<Tab>(initialTrack?"history":"air");
  const [liveData,setLiveData]=useState<JukeboxData | null>(null);
  const draftOwner = useReviewDraftMember();
  useEffect(() => {
    if (!draftOwner || !liveData) return;
    clearClosedReviewDrafts(draftOwner, closedJukeboxDraftTargets(liveData));
  }, [draftOwner, liveData]);
  const [scenario,setScenario]=useState<TestScenario>("empty");
  const [testTracks,setTestTracks]=useState<JukeboxTrack[]>([]);
  const [testReviews,setTestReviews]=useState<TestReviews>({});
  const [replay,setReplay]=useState(0);
  const [airRevision, setAirRevision] = useState(0);
  const [pair, setPair] = useState<{ previous: JukeboxTrack | null; next: JukeboxTrack | null }>({ previous: null, next: null });
  const [pickSide, setPickSide] = useState<"previous" | "next" | null>(null);
  const [transitionRun, setTransitionRun] = useState<number | null>(null);
  const testTransition = test && scenario === "transition";
  const testSunday = test && scenario === "sundayThree";
  const testWeek = test && scenario === "accelerated";
  const [weekRun, setWeekRun] = useState<AcceleratedWeek | null>(null);
  const [sundayStarted, setSundayStarted] = useState(false);
  const [sundayTracks, setSundayTracks] = useState<(JukeboxTrack | null)[]>([null, null, null]);
  const [acceleratedTracks, setAcceleratedTracks] = useState<(JukeboxTrack | null)[]>([null, null, null]);
  const weekTracks = testWeek ? acceleratedTracks : sundayTracks;
  const setWeekTracks = testWeek ? setAcceleratedTracks : setSundayTracks;
  const [weekReviews, setWeekReviews] = useState<TestReviews>({});
  const [pickSundaySlot, setPickSundaySlot] = useState<number | null>(null);
  const [sundayMessage, setSundayMessage] = useState("");
  const alternateWeek = useRef(false);
  const returnScroll = useRef<number | null>(null);

  const [selectedId,setSelectedId]=useState<string | null>(initialTrack ?? null);
  const [detail,setDetail]=useState<JukeboxDetail | null>(null);
  const [proposal,setProposal]=useState<JukeboxEntry | "new" | null>(null);
  const [message,setMessage]=useState("");
  const [detailError,setDetailError]=useState("");
  const focusRevealed = useRef(false);
  const sceneStage = useRef<HTMLDivElement>(null);
  const editRequest = useRef<AbortController | null>(null);
  useEffect(() => () => editRequest.current?.abort(), []);
  const [actionBusy,setActionBusy]=useState(false);
  const [historyPage,setHistoryPage]=useState(0);
  const [search,setSearch]=useState("");
  const [weekFilter,setWeekFilter]=useState("");
  const [dateFilter,setDateFilter]=useState("");
  const [ownerFilter,setOwnerFilter]=useState("");
  const [noteFilter,setNoteFilter]=useState("");
  const [awardFilter,setAwardFilter]=useState<Award | "">("");
  const [chartWeek,setChartWeek]=useState("");

  const pickedTracks = useMemo(() => weekTracks.filter(track => track !== null), [weekTracks]);
  const weekSnapshot = useMemo(() => weekRun ? acceleratedWeekSnapshot(weekRun, pickedTracks) : null, [weekRun, pickedTracks]);
  const publishedTestReviews = weekSnapshot?.reviews ?? (testSunday ? weekReviews : testReviews);
  const weekLocked = Boolean(weekRun && weekRun.phase !== "recap");
  const weekPhase = weekRun?.phase;
  const weekPlan = weekRun?.plan;
  const weekPaused = weekRun?.paused;
  useEffect(() => {
    if (weekPhase !== "broadcast" || weekPaused) return;
    let last = performance.now();
    const update = () => {
      const now = performance.now();
      if (!document.hidden) {
        const delta = Math.min(now - last, 400);
        setWeekRun(current => current && current.plan === weekPlan
          ? tickAcceleratedWeek(current, delta) : current);
      }
      last = now;
    };
    const syncVisibility = () => { last = performance.now(); };
    const timer = window.setInterval(update, 200);
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, [weekPhase, weekPlan, weekPaused]);
  const selectedTestTrack = transitionRun !== null ? pair.next : pair.previous;
  const data=useMemo(() => {
    if (!test) return liveData;
    if (testWeek) return weekSnapshot ? simulateJukebox(scenario, pickedTracks, weekSnapshot.reviews, weekSnapshot.now) : null;
    if (testSunday) {
      return sundayStarted
        ? simulateJukebox(scenario, weekTracks.filter(track => track !== null), weekReviews)
        : null;
    }
    const tracks = testTransition ? selectedTestTrack ? [selectedTestTrack] : [] : testTracks;
    return simulateJukebox(scenario, tracks, testReviews);
  }, [test, scenario, testTracks, testReviews, liveData, testTransition, selectedTestTrack, testSunday, sundayStarted, weekTracks, weekReviews, testWeek, pickedTracks, weekSnapshot]);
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
  const viewId=selectedId ?? (tab==="air"?active?.id ?? null:null);
  const detailRequest=useRef<AbortController | null>(null);
  const refreshDetail=useCallback(async (id: string | null)=>{
    detailRequest.current?.abort();
    if (test || !id) return;
    const controller=new AbortController();
    detailRequest.current=controller;
    try {
      const result=await jukeboxRequest<JukeboxDetail>(`?id=${encodeURIComponent(id)}${admin?"&admin=1":""}`,undefined,controller.signal);
      if(!controller.signal.aborted){
        if (result.state === "withdrawn" || result.ownHidden) clearClosedReviewDrafts(draftOwner, [{ family: "jukebox", id }]);
        setDetail(result);setDetailError("");
      }
    } catch(reason) {
      if(!controller.signal.aborted)setDetailError(reason instanceof Error?reason.message:"Ce morceau est indisponible.");
    }
  },[admin,test,draftOwner]);

  useEffect(()=>{
    const timer=window.setTimeout(()=>void refreshDetail(viewId),0);
    return ()=>{window.clearTimeout(timer);detailRequest.current?.abort();};
  },[refreshDetail,viewId,serverNow]);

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
    ? testJukeboxDetail(rows.find(row => row.id === viewId),data.now,publishedTestReviews)
    : detail?.id===viewId?detail:null;
  const onAir = !data?.sunday && !selectedId && tab === "air";
  const weekTransition = weekRun?.phase === "transition";
  const rehearsal = weekTransition && !data?.sunday ? replay * 4 + weekRun.step
    : testTransition ? transitionRun ?? undefined : test && scenario === "playing" ? replay : undefined;
  const revealTarget = onAir && active?.track && (!test || rehearsal !== undefined) ? active : null;
  const publishedHistory = rows.filter(row => row.track && row.state === "booked" && active && Date.parse(row.start) < Date.parse(active.start));
  const previous = test
    ? testWeek ? publishedHistory[0] ?? null
      : testTransition && pair.previous && active ? { ...active, id: "test-previous-" + pair.previous.id, track: pair.previous } : null
    : publishedHistory.find(row => row.id === data?.seenBroadcast) ?? publishedHistory[0] ?? null;
  const reveal = useJukeboxReveal({
    target: revealTarget, previous, memberId: admin || test ? undefined : memberId,
    seen: data?.seenBroadcast, rehearsal, viewRevision: airRevision, allowCoverFallback: testWeek,
  });
  useLayoutEffect(() => {
    if (reveal.phase !== "done" || !focusRevealed.current) return;
    focusRevealed.current = false;
    sceneStage.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [reveal.phase]);
  const presenting = reveal.phase === "preparing" || reveal.phase === "outgoing" || reveal.phase === "incoming";
  const detailAppearance = useJukeboxDetailAppearance(selectedId ? shown : null);
  const detailReady = Boolean(selectedId && shown && detailAppearance.ready);
  const displayed = revealTarget ? reveal.entry : selectedId ? detailReady ? shown : null : tab === "air" ? active : null;
  const originTrack = tab === "air" && !data?.sunday ? (revealTarget ? reveal.entry : active)?.track : undefined;
  const atmospherePalette = admin ? undefined : detailReady ? detailAppearance.palette : originTrack?.palette;
  const atmosphereTrackId = detailReady ? shown?.track?.id : originTrack?.id;
  const visualTheme = useMemo(() => jukeboxVisualTheme(atmospherePalette, atmosphereTrackId), [atmospherePalette, atmosphereTrackId]);
  const transitionKind = selectedId ? "history" : previous ? "handoff" : "arrival";
  useLayoutEffect(() => {
    if (selectedId) window.scrollTo({ top: 0, behavior: "instant" });
    else if (returnScroll.current !== null) {
      window.scrollTo({ top: returnScroll.current, behavior: "instant" });
      returnScroll.current = null;
    }
  }, [selectedId]);
  const open=(id:string)=>{
    if (weekLocked || id === selectedId) return;
    if (!selectedId) returnScroll.current = window.scrollY;
    setSelectedId(id);setDetailError("");setAirRevision(value=>value+1);
  };
  const go=(target:Tab)=>{
    if (!test && !admin) clearSiteNavigationAnchor(Object.values(jukeboxSections));
    if (target !== tab) returnScroll.current = null;
    setTab(target);setSelectedId(null);setDetailError("");
    if (target !== tab || selectedId) setAirRevision(value=>value+1);
  };
  const refreshCurrent=refresh;
  const propose = async (entry: JukeboxEntry | "new") => {
    if (test) return;
    editRequest.current?.abort();
    if (entry === "new" || entry.track || admin) { setProposal(entry); return; }
    const controller = new AbortController();
    editRequest.current = controller;
    setMessage("");
    try {
      const editable = await jukeboxRequest<JukeboxDetail>(`?edit=1&id=${encodeURIComponent(entry.id)}`, undefined, controller.signal);
      if (!controller.signal.aborted) setProposal(editable);
    } catch (reason) {
      if (!controller.signal.aborted) setMessage(reason instanceof Error ? reason.message : "Réservation indisponible.");
    }
  };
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
  const collectionTrack = admin ? undefined : rows.find(row=>row.track?.palette?.length)?.track;
  const collectionTheme = jukeboxVisualTheme(collectionTrack?.palette, collectionTrack?.id);
  const sundayRank=finished.filter(row=>row.week===data?.week)
    .sort((a,b)=>(b.average??-1)-(a.average??-1)||b.slot.localeCompare(a.slot));
  const sundayView = data?.sunday && tab === "air" && !selectedId;
  const sundayBroadcasts = [...sundayRank].sort((a, b) => a.slot.localeCompare(b.slot));
  const sundayTheme = jukeboxVisualTheme();
  const sundayReveal = useJukeboxSundayReveal(sundayView ? data.week : undefined,
    sundayBroadcasts.map(row => row.track?.cover), admin || test ? undefined : memberId,
    data?.seenSunday, (testSunday && sundayStarted) || testWeek ? replay : undefined, testWeek);
  const weekSceneReady = data?.sunday ? sundayReveal.phase === "done" : reveal.phase === "done" || reveal.phase === "fallback";
  useEffect(() => {
    if (!weekTransition || !weekSceneReady) return;
    const frame = requestAnimationFrame(() => setWeekRun(current =>
      current && current.plan === weekPlan ? finishAcceleratedTransition(current) : current));
    return () => cancelAnimationFrame(frame);
  }, [weekTransition, weekSceneReady, weekPlan]);
  const focusSunday = useRef(false);
  useLayoutEffect(() => {
    if (sundayReveal.phase !== "done" || !focusSunday.current) return;
    focusSunday.current = false;
    document.getElementById("jb-sunday-title")?.focus({ preventScroll: true });
  }, [sundayReveal.phase]);


  const choosePairTrack = useCallback((track: JukeboxTrack) => {
    if (!pickSide) return;
    setPair(current => ({ ...current, [pickSide]: track }));
    setTransitionRun(null);
    setPickSide(null);
  }, [pickSide]);
  const startTestTransition = () => {
    setReplay(replay + 1);
    setTransitionRun(replay + 1);
    go("air");
  };
  const chooseSundayTrack = useCallback((track: JukeboxTrack) => {
    if (pickSundaySlot === null) return;
    const duplicate = weekTracks.some((existing, index) => index !== pickSundaySlot && existing
      && (existing.id === track.id || (!testWeek && Boolean(track.album && existing.album
        && existing.album.toLocaleLowerCase("fr") === track.album.toLocaleLowerCase("fr")
        && existing.artist.toLocaleLowerCase("fr") === track.artist.toLocaleLowerCase("fr")))));
    if (duplicate) setSundayMessage(testWeek ? "Ce morceau occupe déjà un autre créneau." : "Choisis un morceau d’un autre album ou single.");
    else {
      if (testWeek) preloadJukeboxTracks([track]);
      const replacedId = weekTracks[pickSundaySlot]?.id;
      setWeekTracks(current => current.map((item, index) => index === pickSundaySlot ? track : item));
      if (!testWeek && replacedId !== undefined && replacedId !== track.id) {
        setWeekReviews(current => {
          const next = { ...current };
          delete next[replacedId];
          return next;
        });
      }
      setSundayMessage("");
    }
    setPickSundaySlot(null);
  }, [pickSundaySlot, testWeek, weekTracks, setWeekTracks]);

  const changeTestScenario=(value: TestScenario)=>{
    setScenario(value);
    setSundayStarted(false);
    setWeekRun(null);
    setSundayMessage("");
    setProposal(null);
    setPickSundaySlot(null);
    setPickSide(null);
    setTransitionRun(null);
    setReplay(count => count + 1);
    go("air");
  };
  const runAcceleratedWeek = (seed: number) => {
    if (pickedTracks.length !== 3 || new Set(pickedTracks.map(track => track.id)).size !== 3) return;
    go("air");
    setReplay(value => value + 1);
    setWeekRun(startAcceleratedWeek(pickedTracks, seed));
  };
  const changeTestReview=(trackId: number, action: "saveReview" | "deleteReview" | "sample", fields: ReviewFields = {})=>{
    if (testWeek) {
      if (active?.track?.id === trackId) setWeekRun(current => current && current.step === weekRun?.step
        ? editAcceleratedReview(current, trackId, action, fields.rating, fields.comment) : current);
      return;
    }
    setTestReviews(reviews => ({
      ...reviews,
      [trackId]:editTestReview(reviews[trackId] ?? [],action,fields.rating,fields.comment),
    }));
  };

  const hash = useSiteNavigationAnchor();
  const navigationAnchor = !admin && !test && Object.values<string>(jukeboxSections).includes(hash) ? hash : "";
  const destinationTab: Tab = navigationAnchor === jukeboxSections.history ? "history" : navigationAnchor === jukeboxSections.charts ? "charts" : "air";
  useEffect(() => {
    if (!navigationAnchor) return;
    const frame = window.requestAnimationFrame(() => {
      returnScroll.current = null;
      setTab(destinationTab);
      setSelectedId(null);
      setDetailError("");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [destinationTab, navigationAnchor]);
  useSiteNavigationScroll(navigationAnchor, Boolean(data && !selectedId && tab === destinationTab &&
    (navigationAnchor !== jukeboxSections.programme || (!presenting && sundayReveal.phase === "done"))));

  return <main className="page jukebox-page" id={jukeboxSections.air} data-reveal-phase={reveal.phase} data-tone={visualTheme.family}
    data-transition={transitionKind} data-sunday={sundayView || undefined}
    style={visualTheme.vars as CSSProperties}>
      <JukeboxAtmosphere visualTheme={visualTheme} archive={Boolean(selectedId)} />
      {testExit && <div className="jb-test-banner">
        <strong>MODE TEST — ADMINISTRATEUR</strong>
        <Link className="button button--dark" href={testExit} replace onNavigate={()=>{
          setTestTracks([]);
          setPair({ previous: null, next: null });
          setTestReviews({});
          setProposal(null);
          changeTestScenario("empty");
        }}>Quitter le mode test</Link>
      </div>}
      <header className="jb-page-heading">
        <p className="eyebrow">{admin?"ADMINISTRATION":"DOL ZIKLUB"}</p>
        <h1><span className="jb-signature-prefix">Le</span>{" "}<span className="jb-signature" data-ornament={visualTheme.decorations.signature}><span className="jb-signature__text">Jukebox</span></span></h1>
        {admin?<Link className="text-link" href="/admin">← Administration</Link>:<p className="page-lede">Un morceau à partager. Deux jours pour en parler.</p>}
        {jukeboxTestModeEnabled && !test && (admin || canTest) && <p><Link className="text-link" href={admin ? "/admin/jukebox/test" : "/admin/jukebox/test?depuis=jukebox"}>Ouvrir le mode test</Link></p>}
      </header>
      {test && <div className="jb-test-controls">
        {!testTransition && !testSunday && !testWeek && <button className="button" type="button" onClick={()=>setProposal("new")}>
          {testTracks.length ? "Changer de morceau" : "Choisir un morceau Deezer"}
        </button>}
        <label>Scénario simulé
          <select value={scenario} onChange={event=>changeTestScenario(event.target.value as TestScenario)}>
            {(Object.keys(testScenarios) as TestScenario[]).map(value=><option key={value} value={value}>{testScenarios[value]}</option>)}
          </select>
        </label>
        {active?.track && (!testWeek || weekPhase === "broadcast") && <button className="button button--dark" type="button"
          disabled={testWeek && (weekPaused || weekRun?.additional[active.track.id]?.some(review => !review.own))}
          onClick={()=>changeTestReview(active.track!.id,"sample")}>Ajouter un verdict fictif</button>}
      </div>}
      {test && <details className="jb-panel jb-theme-inspector">
        <summary>Direction artistique · {visualTheme.name}</summary>
        {visualTheme.palette.length > 0 && <ul aria-label="Palette extraite de la pochette">
          {visualTheme.palette.map(color => <li key={color}><span style={{ backgroundColor: color }} />{color}</li>)}
        </ul>}
        <pre>{Object.entries(visualTheme.vars).map(([property,value]) => `${property} = ${value}`).join("\n")}</pre>
      </details>}
      {testTransition && <div className="jb-test-pair">
        {(["previous", "next"] as const).map(side => {
          const track = pair[side];
          const label = side === "previous" ? "Morceau précédent" : "Nouveau morceau";
          return <section key={side} className="jb-panel">
            <h2>{label}</h2>
            {track && <div className="jb-selected">
              {track.cover && <img src={track.cover} alt="" width={54} height={54} />}
              <p><b>{track.title}</b><br />{track.artist}</p>
            </div>}
            <button type="button" className="button button--dark" onClick={() => setPickSide(side)}>
              {track ? "Changer" : "Choisir"} <span className="jb-sr-only">{label.toLowerCase()}</span>
            </button>
          </section>;
        })}
        <div className="jb-inks">
          <button type="button" className="button" disabled={!pair.previous || !pair.next || presenting} onClick={startTestTransition}>
            {transitionRun === null ? "Lancer la transition" : "Rejouer"}
          </button>
          <button type="button" className="button button--dark" disabled={!pair.previous || !pair.next || presenting}
            onClick={() => {setPair({ previous: pair.next, next: pair.previous });setTransitionRun(null);}}>Inverser</button>
        </div>
      </div>}
      {weekRun && data && <section className="jb-panel jb-week-simulation" aria-label="Suivi de la semaine accélérée">
        <strong>SIMULATION ADMIN — DONNÉES FICTIVES</strong>
        <div>
          <time dateTime={data.now}>{formatJukeboxTime(data.now)}</time>
          {active?.track && <> · {active.track.title}</>}
          {weekPhase === "broadcast" && <> · {Math.ceil((acceleratedBroadcastMs - weekRun.elapsed) / 1000)} s avant la transition</>}
        </div>
        <progress aria-label="Progression de la semaine" max={3 * acceleratedBroadcastMs}
          value={weekRun.step * acceleratedBroadcastMs + weekRun.elapsed} />
        {weekTransition && <p role="status">{weekPaused ? "Pause à la fin de la transition." : "Transition en cours."}</p>}
        {weekPhase === "recap" && <p role="status">Semaine terminée · Bilan du dimanche</p>}
        <div className="jb-inks">
          {weekLocked && <button className="button" type="button"
            onClick={() => setWeekRun(current => current && { ...current, paused: !current.paused })}>
            {weekPaused ? "Reprendre" : "Mettre en pause"}
          </button>}
          <button className="button button--dark" type="button" onClick={() => runAcceleratedWeek(weekRun.seed)}>Redémarrer</button>
          {weekPhase === "recap" && <button className="button button--dark" type="button"
            onClick={() => runAcceleratedWeek(weekRun.seed + 1)}>Nouvelle simulation</button>}
          <button className="button button--dark" type="button" onClick={() => { go("air"); setWeekRun(null); }}>Modifier les morceaux</button>
        </div>
      </section>}
      {(testSunday || (testWeek && !weekRun)) && (sundayStarted
        ? <p><button className="button button--dark" type="button" onClick={() => {
            returnScroll.current = null; go("air"); setSundayStarted(false);
          }}>Retour à la semaine simulée</button></p>
        : <JukeboxSundayTest key={scenario} tracks={weekTracks} reviews={weekReviews} message={sundayMessage} accelerated={testWeek}
          onPick={setPickSundaySlot}
          onRate={(trackId, reviewId, rating) => setWeekReviews(current => ({
            ...current, [trackId]: current[trackId].map(review => review.id === reviewId ? { ...review, rating } : review),
          }))}
          onGenerate={() => {
            setWeekReviews(generateSundayReviews(weekTracks.filter(track => track !== null), alternateWeek.current));
            alternateWeek.current = !alternateWeek.current;
          }}
          onClear={() => setWeekReviews({})}
          onStart={() => { if (testWeek) runAcceleratedWeek(1); else {go("air");setReplay(value=>value+1);setSundayStarted(true);} }}
          onReset={() => {setWeekTracks([null, null, null]);setSundayMessage("");if (!testWeek) {setWeekReviews({});alternateWeek.current = false;}}}
        />)}
      {(!testSunday || sundayStarted) && (!testWeek || weekRun) && <nav className="sheet-tabs" aria-label="Le Jukebox">
        {tabs.map(item=><button type="button" key={item.id} className={tab===item.id?"active":undefined} aria-pressed={tab===item.id} disabled={weekLocked && item.id !== "air"} onClick={()=>go(item.id)}>{item.label}</button>)}
      </nav>}
      {message && <p className="note jb-message" role="status">{message}</p>}
      {!data && !testSunday && !testWeek && <p>{message?<button className="button button--dark" type="button" onClick={()=>void refresh()}>Réessayer</button>:"Ouverture du Jukebox…"}</p>}

      {(displayed || presenting || selectedId || reveal.phase === "fallback") && <div className="jb-stage" ref={sceneStage}>
      <div className="jb-stage__status">
      {presenting && <div className="jb-reveal-controls">
        <p role="status">{reveal.phase === "preparing" ? "Préparation du morceau…" : "Révélation du morceau en cours…"}</p>
        {reveal.phase !== "preparing" && <button type="button" className="text-link jb-stage__skip"
          onClick={() => {focusRevealed.current = true; reveal.skip();}}>Passer la transition</button>}
      </div>}
      {!testWeek && reveal.phase === "fallback" && <p className="jb-reveal-controls" role="status">La révélation n’a pas pu se charger.
        <button type="button" className="button button--dark" onClick={() => {
          if (test) reveal.retry();
          else void refresh().then(reveal.retry);
        }}>Réessayer la révélation</button>
      </p>}
      {selectedId && !detailReady && !detailError && <p className="note" role="status">Ouverture de la fiche du morceau…</p>}
      </div>
      {data && displayed ? <TrackFeature key={`${displayed.id}-${displayed.track?.id}-${test ? replay : ""}`} entry={displayed} now={data.now} result={activeResult}
        avatarBase={avatarBase} onCopyLink={!admin&&!test} visualOnly={presenting} distinctions={winning.get(displayed.id)}
        label={visualTheme.colors?.label} test={test} theme={visualTheme} virtual={testWeek}/>
        : (presenting || (selectedId && !detailError)) && <div className="jb-feature" aria-hidden="true">
          <div className="jb-sleeve"><div className="cover-frame" /></div>
        </div>}
      </div>}
      {data && shown && (!selectedId || detailReady) && !presenting && (admin || (Date.parse(shown.start)<=Date.parse(data.now) && shown.state==="booked")) && <>
        <Verdicts key={shown.id} detail={testWeek && (weekPaused || weekPhase !== "broadcast") ? { ...shown, canReview: false } : shown} avatarBase={avatarBase} admin={admin} onChange={refreshCurrent} theme={visualTheme}
          onTestReview={test && shown.track ? (action,fields)=>changeTestReview(shown.track!.id,action,fields) : undefined} />
        {admin && <section className="jb-panel"><h3>Envois et journal</h3>
          <p>{Object.entries(shown.deliveries??{}).map(([state,count])=>`${count} ${deliveryLabels[state]??state}`).join(" · ") || "Aucun envoi enregistré."}</p>
          <ul>{shown.audit?.map((row,index)=><li key={index}>{formatJukeboxDate(row.at)} · {auditLabels[row.action]??row.action} · {row.actor.name}{row.detail.reason?` · ${row.detail.reason}`:""}</li>)}</ul>
          {shown.state==="booked" && Date.parse(shown.start)<=Date.parse(data.now) &&
            <button type="button" className="button button--dark" disabled={actionBusy} onClick={()=>void mutation("withdraw",shown)}>Retirer le morceau</button>}
        </section>}
      </>}
      {detailError && viewId && <p role="status">{detailError} <button type="button" className="button button--dark" onClick={()=>void refreshDetail(viewId)}>Réessayer</button></p>}
      {selectedId && <button className="button button--dark jb-back" type="button" onClick={()=>{setSelectedId(null);setDetailError("");}}>
        {tab === "air" && data?.sunday ? "Revenir au bilan du dimanche" : "Revenir à la liste"}
      </button>}

      {data && !selectedId && tab==="air" && <>
        {!data.sunday && navigationAnchor === jukeboxSections.recap && <section id={jukeboxSections.recap} className="jb-panel">
          <h2>Bilan de la semaine</h2><p>Le bilan est publié le dimanche, après les diffusions de la semaine.</p>
        </section>}
        {data.sunday && (sundayReveal.phase === "preparing"
          ? <p className="jb-sunday-loading" id={jukeboxSections.recap} role="status">Préparation du bilan du dimanche…</p>
          : sundayReveal.phase === "revealing"
            ? <section className="jb-panel jb-week-reveal" id={jukeboxSections.recap} aria-labelledby="jb-week-reveal-title">
                <header><p className="eyebrow">Fin des diffusions</p><h2 id="jb-week-reveal-title">Bilan du dimanche</h2></header>
                <div className="jb-week-reveal__sleeves" aria-hidden="true">
                  {sundayBroadcasts.map(row => row.track && <div key={row.id}><Cover track={row.track}/></div>)}
                </div>
                <button className="button button--dark" type="button" onClick={() => {
                  focusSunday.current = true;
                  sundayReveal.skip();
                }}>Passer la transition</button>
              </section>
            : <SundayRecap results={sundayRank} winners={winning} avatarBase={avatarBase} onOpen={open} theme={sundayTheme}/>)}
        {!active && !data.sunday && <IdlePlateau />}
        {!presenting && sundayReveal.phase === "done" && <Programme data={data} admin={admin} test={test} virtual={testWeek} detailLocked={weekLocked} avatarBase={avatarBase} actionBusy={actionBusy} theme={data.sunday?sundayTheme:visualTheme}
          onPropose={entry => void propose(entry)} onOpen={open} onMutation={mutation}/>}
      </>}

      {data && !selectedId && tab==="history" && <section className="jb-panel" id={jukeboxSections.history} {...surfaceTextureProps(collectionTheme,"history")}>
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

      {data && !selectedId && tab==="charts" && <section className="jb-charts">
        <header className="jb-charts__heading">
          <h2 id={jukeboxSections.charts}>Palmarès du Jukebox</h2>
          <label>Période<select value={chartWeek} onChange={event=>setChartWeek(event.target.value)}>
            <option value="">Toutes les semaines</option>{[...new Set(finished.filter(row=>row.week!==data.week||data.sunday).map(row=>row.week))].map(week=><option key={week} value={week}>{formatJukeboxWeek(week)}</option>)}
          </select></label>
        </header>
        <dl className="jb-chart-stats" {...surfaceTextureProps(collectionTheme,"recap")}>
          <div><dt>Morceaux diffusés</dt><dd>{scoped.length}</dd></div>
          <div><dt>Verdicts</dt><dd>{voteTotal}</dd></div>
          <div><dt>Moyenne générale</dt><dd>{voteTotal ? formatScore(totalScore/voteTotal)+"/5" : "—"}</dd></div>
        </dl>
        <div className="jb-awards">{awardKeys.map(award=><AwardCard key={award} award={award}
          results={leaders[award]}
          total={scoped.length} votes={voteTotal} avatarBase={avatarBase} onOpen={open}/>)}</div>
      </section>}
      {pickSundaySlot !== null && <JukeboxProposal key={pickSundaySlot} nextSlot={null} admin={false}
        onClose={() => setPickSundaySlot(null)} onSaved={refreshCurrent} onPreview={chooseSundayTrack}
        previewTitle={sundaySlots[pickSundaySlot]}/>}
      {pickSide && <JukeboxProposal key={pickSide} nextSlot={null} admin={false}
        onClose={() => setPickSide(null)} onSaved={refreshCurrent} onPreview={choosePairTrack}
        previewTitle={pickSide === "previous" ? "Morceau précédent" : "Nouveau morceau"}/>}
      {data && proposal && <JukeboxProposal entry={proposal==="new"?undefined:proposal} nextSlot={data.nextSlot} admin={admin}
        onClose={()=>setProposal(null)} onSaved={refreshCurrent} onPreview={test ? chooseTestTrack : undefined}/>}
  </main>;
}
