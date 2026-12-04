import { wrappedParisDay } from "./wrapped-calendar";
import { albumIdentityKey } from "./album-live-sync";

type DateString = string;
export type WrappedWindow = { edition:number; from:DateString | null; until:DateString };
export type WrappedMember = { id:string; name:string; username:string; at:DateString; profileHref?:string; avatar?:string };
type Entry = { id:string; occurrence:string; draw:number; kind:string; at:DateString|null; deadline:string|null;
  proposer:string|null; listener:string|null; title:string; artist:string; archive:string|null; year:number|null; genres:string[]|null };
type AlbumVerdict = { occurrence:string; reference:string; member:string; rating:number; at:DateString; deadline:string|null; words:number };
type Extra = { id:string; proposer:string; listener:string; title:string; artist:string; at:DateString; reviewed:DateString|null; rating:number|null; words:number };
type Track = { id:string; track_id:number; proposer:string; isrc:string|null; title:string; artist:string; cover:string|null; at:DateString };
type TrackVerdict = { occurrence:string; member:string; rating:number; at:DateString|null; window:DateString; words:number };
type Activity = { member:string; at:DateString };
type Reaction = Activity & { meme:string; value:number };
export type WrappedSource = {
  members:WrappedMember[]; entries:Entry[]; albums:AlbumVerdict[]; extras:Extra[]; tracks:Track[]; verdicts:TrackVerdict[];
  memes:(Activity & {id:string;title:string|null})[]; reactions:Reaction[];
  comments:(Activity & {id:string;meme:string})[]; runs:Activity[]; records:(Activity & {score:number})[];
};
export type WrappedMedia = { title:string; artist:string; cover:string|null; href:string|null; year:number|null;
  genres:string[]; duration:number|null; bestTrack?:{title:string;url:string|null}; trackId?:number };
export type WrappedCatalogue = { albums:Record<string,WrappedMedia>; memes:Record<string,{title:string;src:string}> };
type Rating = { work:string; occurrence:string; member:string; score:number; words:number; at:DateString|null; deadline:string|null };
type Proposal = { work:string; occurrence:string; owner:string|null; at:DateString|null; kind:"classique"|"global"|"supplémentaire"|"jukebox" };
type Candidate = { id:string; title:string; value:number; count:number; media?:WrappedMedia; detail?:string; profileHref?:string; avatar?:string };
export type WrappedRank = Candidate & { rank:number };
export type WrappedChapter = "intro"|"albums"|"jukebox"|"critique"|"chronologie"|"relations"|"communaute"|"personnalite"|"recap";
export const wrappedChapters: readonly WrappedChapter[] = ["intro","albums","jukebox","critique","chronologie","relations","communaute","personnalite","recap"];
export type WrappedProgress = { shared:boolean; chapter:WrappedChapter|null; opened:boolean };
const average = (values:number[]) => values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
const score = (value:unknown):value is number => typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=5;
const group = <T>(rows:T[], key:(row:T)=>string) => {
  const groups = new Map<string,T[]>();
  for (const row of rows) {
    const id=key(row), bucket=groups.get(id);
    if (bucket) bucket.push(row); else groups.set(id,[row]);
  }
  return groups;
};
const unique = <T>(rows:T[], key:(row:T)=>string) => [...group(rows,key).values()].map(rows=>rows[0]);
const same = (a:number,b:number) => Math.abs(a-b)<1e-10;
export function wrappedRank(rows:Candidate[], order:1|-1=-1, limit=3):WrappedRank[] {
  const sorted=[...rows].filter(row=>Number.isFinite(row.value)).sort((a,b)=>
    same(a.value,b.value) ? a.title.localeCompare(b.title,"fr") || a.id.localeCompare(b.id) : order*(a.value-b.value));
  let rank=0;
  return sorted.flatMap((row,index)=>{
    if (index===0 || !same(row.value,sorted[index-1].value)) rank=index+1;
    return rank<=limit ? [{...row,rank}] : [];
  });
}
export function wrappedCompatibility(a:Map<string,number>, b:Map<string,number>) {
  const differences=[...a].flatMap(([key,value])=>b.has(key)?[Math.abs(value-b.get(key)!)]:[]);
  const mean=average(differences);
  return mean===null ? null : { value:100*(1-mean/5), count:differences.length };
}
export const wrappedActivityWeights = { albums:65, jukebox:20, memes:10, wheely:5 } as const;
const memeCapPerDay=5;
const blankMedia = (title:string,artist:string):WrappedMedia => ({title,artist,cover:null,href:null,year:null,genres:[],duration:null});
function inPeriod(at:DateString|null, window:WrappedWindow) {
  return Boolean(at && Number.isFinite(Date.parse(at)) && (!window.from || Date.parse(at)>=Date.parse(window.from)) && Date.parse(at)<Date.parse(window.until));
}
const byValue = (labels:string[]) => [...group(labels,label=>label.trim().toLocaleLowerCase("fr")).values()].map(values=>({title:values[0].trim(),count:values.length}))
  .sort((a,b)=>b.count-a.count || a.title.localeCompare(b.title,"fr"));
type Signals = {rated:number; average:number; variance:number; words:number; late:number; dated:number; jukebox:number;
  extremes:number; genres:number; decades:number; decadesOld:number; recent:number; proposals:number; gap:number;
  repeat:number; concentration:number; activeMonths:number; stable:boolean };
type PersonalityRule = [name:string, description:string, eligible:(s:Signals)=>boolean];
const characters: PersonalityRule[] = [
  ["Plume du DOL","Tu transforms tes écoutes en véritables chroniques.",s=>s.words>=1200],
  ["Jukebox humain","Tu as autant de choses à dire sur les morceaux que sur les albums.",s=>s.jukebox>=5&&s.jukebox>=s.rated],
  ["Juge impitoyable","Tu distribues les points au compte-gouttes.",s=>s.rated>=3&&s.average<2],
  ["Cœur d’artichaut","Tu donnes facilement ton cœur et tes étoiles.",s=>s.rated>=3&&s.average>=4.5],
  ["Retardataire","Les échéances ont souvent entendu parler de toi après coup.",s=>s.dated>=3&&s.late>=2&&s.late/s.dated>=.5],
  ["Avocat du diable","Ton écart avec le club mérite sa propre piste bonus.",s=>s.gap>=2.5],
  ["Éclectique","Plusieurs styles se côtoient dans ta sélection.",s=>s.genres>=6],
  ["Nostalgique","Les décennies les plus anciennes occupent une place importante dans tes verdicts.",s=>s.rated>=4&&s.decadesOld>=.75],
  ["Avant-gardiste","Tes verdicts portent souvent sur des sorties de l’année.",s=>s.rated>=4&&s.recent>=.75],
  ["Obsessionnel","Certains disques ont droit à plusieurs passages dans tes verdicts.",s=>s.repeat>=3],
  ["Métronome","Tes verdicts sont réguliers et rendus à temps.",s=>s.stable&&s.dated>=3&&s.late===0],
  ["Imprévisible","Tes notes couvrent un large éventail.",s=>s.rated>=4&&s.variance>=1.8],
  ["Provocateur","Ta grille de notes aime les extrêmes.",s=>s.rated>=4&&s.extremes>=.65],
  ["Disquaire","Tu alimentes régulièrement le rayon des propositions.",s=>s.proposals>=5],
  ["Infatigable","Tes verdicts traversent plusieurs mois de la période.",s=>s.activeMonths>=5&&s.rated>=8],
  ["Collectionneur","Tu as accumulé une belle série d’albums évalués.",s=>s.rated>=10],
  ["Diplomate","Tes notes occupent souvent le milieu de l’échelle.",s=>s.rated>=4&&s.variance<=.35],
  ["Sniper","Tu concentres tes verdicts sur un petit groupe d’artistes.",s=>s.rated>=4&&s.concentration>=.72],
  ["Explorateur","Tu as noté des disques issus de plusieurs décennies.",s=>s.decades>=3],
];

export function calculateWrapped(source:WrappedSource, catalogue:WrappedCatalogue, window:WrappedWindow) {
  const members=source.members.filter(member=>inPeriod(member.at,{...window,from:null}));
  const names=new Map(members.map(member=>[member.id,member.name]));
  const profiles=new Map(members.map(member=>[member.id,{profileHref:member.profileHref,avatar:member.avatar}]));
  const validMember=(id:string)=>names.has(id);
  const albumWorks=new Map<string,WrappedMedia>();
  const trackWorks=new Map<string,WrappedMedia>();
  const entryMap=new Map<string,Entry>();
  const proposals:Proposal[]=[];
  const registerAlbum=(title:string,artist:string,archive?:string|null,year?:number|null,genres?:string[]|null) => {
    const key=albumIdentityKey(title,artist);
    const archived=catalogue.albums[archive??""]??catalogue.albums[key];
    const previous=albumWorks.get(key)??archived??blankMedia(title,artist);
    const media={...previous,year:year??previous.year,genres:genres??previous.genres};
    albumWorks.set(key,media);
    return key;
  };
  for (const entry of source.entries) {
    entryMap.set(entry.id,entry);
    const work=registerAlbum(entry.title,entry.artist,entry.archive,entry.year,entry.genres);
    proposals.push({work,occurrence:entry.occurrence,owner:entry.proposer,at:entry.at,kind:entry.kind==="global"?"global":"classique"});
  }
  const datedAlbums:Rating[]=[];
  for (const verdict of source.albums) {
    if (!score(verdict.rating)||!validMember(verdict.member)||!inPeriod(verdict.at,window)) continue;
    const entry=entryMap.get(verdict.reference);
    const archived=catalogue.albums[verdict.reference];
    if (!entry&&!archived) continue;
    const work=entry ? albumIdentityKey(entry.title,entry.artist) : registerAlbum(archived.title,archived.artist,verdict.reference);
    datedAlbums.push({work,occurrence:verdict.occurrence,member:verdict.member,score:verdict.rating,at:verdict.at,words:verdict.words,deadline:verdict.deadline});
  }
  for (const extra of source.extras) {
    const work=registerAlbum(extra.title,extra.artist), occurrence="extra:"+extra.id;
    proposals.push({work,occurrence,owner:extra.proposer,at:extra.at,kind:"supplémentaire"});
    if (extra.reviewed && inPeriod(extra.reviewed,window) && score(extra.rating) && validMember(extra.listener)) {
      datedAlbums.push({work,occurrence,member:extra.listener,score:extra.rating,at:extra.reviewed,words:extra.words,deadline:null});
    }
  }
  const albumRatings=unique(datedAlbums,row=>row.occurrence+"|"+row.member);
  const tracks=new Map<string,string>();
  for (const track of source.tracks) {
    const work=String(track.track_id);
    tracks.set(track.id,work);
    trackWorks.set(work,{...blankMedia(track.title,track.artist),cover:track.cover,trackId:track.track_id,
      href:`/jukebox?morceau=${track.id}`});
    proposals.push({work,occurrence:track.id,owner:track.proposer,at:track.at,kind:"jukebox"});
  }
  const trackRatings=unique(source.verdicts.flatMap((verdict):Rating[]=>{
    const work=tracks.get(verdict.occurrence);
    if (!work||!score(verdict.rating)||!validMember(verdict.member)||!inPeriod(verdict.at??verdict.window,window)) return [];
    return [{work,occurrence:verdict.occurrence,member:verdict.member,score:verdict.rating,at:verdict.at,words:verdict.words,deadline:null}];
  }),row=>row.occurrence+"|"+row.member);
  const allRatings=[...albumRatings,...trackRatings];
  const canonicalProposals=new Map(unique(proposals,row=>row.occurrence).map(row=>[row.occurrence,row]));
  const newProposals=[...canonicalProposals.values()].filter(row=>inPeriod(row.at,window));
  const ratedByOccurrence=group(allRatings,row=>row.occurrence);
  const byAlbumMember=group(albumRatings,row=>row.member);
  const byTrackMember=group(trackRatings,row=>row.member);
  const averageByWork=(rows:Rating[])=>new Map([...group(rows,row=>row.work)].map(([work,ratings])=>[work,average(ratings.map(row=>row.score))!]));
  const memberAverages=new Map(members.map(member=>[member.id,averageByWork(byAlbumMember.get(member.id)??[])]));
  const clubMeans=group([...memberAverages].flatMap(([member,values])=>[...values].map(([work,value])=>({work,member,value}))),row=>row.work);
  const mediaCandidates=(rows:Rating[],works:Map<string,WrappedMedia>)=>[...group(rows,row=>row.work)].map(([id,ratings])=>{
    const media=works.get(id)!;
    return {id,title:media.title,media,count:ratings.length,value:average(ratings.map(row=>row.score))!};
  });
  const creations=source.memes.filter(row=>validMember(row.member)&&inPeriod(row.at,window));
  const memeOwners=new Map(source.memes.map(row=>[row.id,row.member]));
  const reactions=unique(source.reactions.filter(row=>validMember(row.member)&&[-1,1].includes(row.value)&&inPeriod(row.at,window)),row=>row.meme+"|"+row.member);
  const comments=unique(source.comments.filter(row=>validMember(row.member)&&inPeriod(row.at,window)),row=>row.id);
  const runs=source.runs.filter(row=>validMember(row.member)&&inPeriod(row.at,window));
  const records=source.records.filter(row=>validMember(row.member)&&Number.isSafeInteger(row.score)&&row.score>=0&&inPeriod(row.at,window));
  const memePoints=[...group([...reactions,...comments],row=>row.member+"|"+wrappedParisDay(row.at)).values()]
    .map(rows=>({member:rows[0].member,count:Math.min(memeCapPerDay,rows.length)}));
  const datedEvents=[...newProposals.map(p=>p.at),...allRatings.map(r=>r.at),...creations.map(m=>m.at),
    ...reactions.map(r=>r.at),...comments.map(c=>c.at),...runs.map(r=>r.at),...records.map(r=>r.at)]
    .filter((at):at is string=>at!==null).sort((a,b)=>Date.parse(a)-Date.parse(b));
  const scope={...window,firstEvent:datedEvents[0]??null,lastEvent:datedEvents.at(-1)??null,
    limitations:["Archives et verdicts sans date fiable exclus des statistiques datées.",
      "Notes conservées dans leur valeur disponible au calcul, avec séparation des années par date de publication.",
      "Durée cumulée des œuvres évaluées uniquement si renseignée.",
      "Wheely couvre les fins de parties enregistrées et les records conservés, avec historique des scores incomplet.",
      "Une activité mensuelle sans événement daté vaut zéro dans l’intervalle couvert. Les mois précédant la première trace de 2026 ne sont pas représentés.",
      "Les réactions utilisent la valeur actuellement conservée. Les commentaires anonymes sont exclus."],
    undatedJukeboxVerdicts:trackRatings.filter(row=>row.at===null).length};
  const months:string[]=[];
  const seriesStart=window.from??scope.firstEvent;
  if (seriesStart) {
    const [year,month]=wrappedParisDay(seriesStart).slice(0,7).split("-").map(Number);
    const last=wrappedParisDay(new Date(Date.parse(window.until)-1)).slice(0,7);
    for (let date=new Date(Date.UTC(year,month-1,1));date.toISOString().slice(0,7)<=last;date.setUTCMonth(date.getUTCMonth()+1)) {
      months.push(date.toISOString().slice(0,7));
    }
  }
  const personCandidates=(scores:Map<string,number[]>)=>[...scores].flatMap(([id,values])=>{
    const value=average(values);
    return value!==null&&validMember(id)?[{id,title:names.get(id)!,value,count:values.length,...profiles.get(id)}]:[];
  });
  const curatedClubRates=(id:string)=>[...ratedByOccurrence].flatMap(([key,rows])=>{
    const proposal=canonicalProposals.get(key);
    if (!proposal||proposal.owner!==id) return [];
    const others=rows.filter(row=>row.member!==id);
    const value=average(others.map(row=>row.score));
    return value===null?[]:[{id:key,title:(proposal.kind==="jukebox"?trackWorks:albumWorks).get(proposal.work)!.title,
      value,count:others.length,media:(proposal.kind==="jukebox"?trackWorks:albumWorks).get(proposal.work)!,
      detail:inPeriod(proposal.at,window)?undefined:"Proposition antérieure ou non datée"}];
  });
  const personal=(member:WrappedMember)=>{
    const id=member.id, albums=byAlbumMember.get(id)??[], jukebox=byTrackMember.get(id)??[];
    const ratedWorks=mediaCandidates(albums,albumWorks), myTracks=mediaCandidates(jukebox,trackWorks);
    const owned=newProposals.filter(row=>row.owner===id);
    const ratedIncoming=allRatings.filter(row=>canonicalProposals.get(row.occurrence)?.owner===id&&row.member!==id);
    const receivedAlbums=ratedIncoming.filter(row=>canonicalProposals.get(row.occurrence)?.kind!=="jukebox");
    const receivedTracks=ratedIncoming.filter(row=>canonicalProposals.get(row.occurrence)?.kind==="jukebox");
    const personalMean=memberAverages.get(id)!;
    const compatibility=members.flatMap(other=>{
      if (other.id===id) return [];
      const value=wrappedCompatibility(personalMean,memberAverages.get(other.id)!);
      return value?[{...value,id:other.id,title:other.name,...profiles.get(other.id),detail:value.count===1?"Faible échantillon · un album commun":undefined}]:[];
    });
    const tasteGap=[...personalMean].flatMap(([work,value])=>{
      const others=(clubMeans.get(work)??[]).filter(row=>row.member!==id);
      const mean=average(others.map(row=>row.value));
      if (mean===null) return [];
      const media=albumWorks.get(work)!;
      return [{id:work,title:media.title,media,count:others.length,value:Math.abs(value-mean),personal:value,club:mean}];
    });
    const gap=wrappedRank(tasteGap,-1,1).map(row=>({...row,personal:tasteGap.find(item=>item.id===row.id)!.personal,
      club:tasteGap.find(item=>item.id===row.id)!.club}));
    const proposerRatings=albums.flatMap(row=>{
      const owner=canonicalProposals.get(row.occurrence)?.owner;
      return owner&&owner!==id?[{member:owner,score:row.score,occurrence:row.occurrence}]:[];
    });
    const reciprocal=unique([...proposerRatings.map(row=>({member:row.member,occurrence:row.occurrence,direction:"reçu"})),
      ...receivedAlbums.map(row=>({member:row.member,occurrence:row.occurrence,direction:"proposé"}))],row=>row.member+"|"+row.occurrence+"|"+row.direction);
    const averagesFor=(rows:{member:string;score:number}[])=>personCandidates(new Map([...group(rows,row=>row.member)]
      .map(([member,values])=>[member,values.map(row=>row.score)])));
    const duration=ratedWorks.flatMap(row=>row.media.duration!==null?[row.media.duration]:[]);
    const reliableYears=ratedWorks.flatMap(row=>row.media.year?[row.media.year]:[]);
    const genres=byValue(ratedWorks.flatMap(row=>row.media.genres));
    const decades=byValue(reliableYears.map(year=>String(Math.floor(year/10)*10)));
    const artists=byValue(ratedWorks.map(row=>row.media.artist));
    const activities=[...owned.map(row=>row.at),...albums.map(row=>row.at),...jukebox.map(row=>row.at),
      ...[...creations,...reactions,...comments,...runs].filter(row=>row.member===id).map(row=>row.at)]
      .flatMap(at=>at?[wrappedParisDay(at).slice(0,7)]:[]);
    const counts=new Map(byValue(activities).map(row=>[row.title,row.count]));
    const monthsActivity=months.map(month=>({month,count:counts.get(month)??0}));
    const activeMonths=monthsActivity.filter(row=>row.count>0);
    const genreFirst=new Map<string,string>();
    for (const row of [...albums].sort((a,b)=>a.at!.localeCompare(b.at!))) {
      for (const genre of albumWorks.get(row.work)?.genres??[]) if (!genreFirst.has(genre)) genreFirst.set(genre,wrappedParisDay(row.at!).slice(0,7));
    }
    const draws=new Map(source.entries.map(entry=>[entry.occurrence,entry.draw]));
    const trend=[...group(albums.filter(row=>draws.has(row.occurrence)),row=>String(draws.get(row.occurrence)!))]
      .map(([draw,rows])=>({draw:Number(draw),date:rows.map(row=>row.at!).sort()[0],
        mean:average(rows.map(row=>row.score)),count:rows.length})).sort((a,b)=>a.date.localeCompare(b.date));
    const givenAverage=average(albums.map(row=>row.score));
    const eligibleLate=albums.filter(row=>row.deadline!==null&&row.at!==null);
    const late=eligibleLate.filter(row=>Date.parse(row.at!)>Date.parse(row.deadline!)).length;
    const ownRecords=records.filter(row=>row.member===id).sort((a,b)=>b.score-a.score);
    const haveWork=albums.length+jukebox.length+owned.length>0;
    const community={memes:creations.filter(row=>row.member===id).length,reactions:reactions.filter(row=>row.member===id).length,
      receivedReactions:reactions.filter(row=>memeOwners.get(row.meme)===id&&row.member!==id).length,
      comments:comments.filter(row=>row.member===id).length,
      wheelyDays:new Set(runs.filter(row=>row.member===id).map(row=>wrappedParisDay(row.at))).size,
      wheelyRecord:ownRecords[0]??null};
    const longest=albums.length?Math.max(...albums.map(row=>row.words)):null;
    const signal:Signals={rated:albums.length,average:givenAverage??0,variance:average(albums.map(row=>(row.score-(givenAverage??0))**2))??0,
      words:albums.reduce((total,row)=>total+row.words,0),late,dated:eligibleLate.length,jukebox:jukebox.length,
      extremes:albums.length?albums.filter(row=>row.score===0||row.score===5).length/albums.length:0,
      genres:genres.length,decades:decades.length,decadesOld:reliableYears.length?reliableYears.filter(year=>year<=1989).length/reliableYears.length:0,
      recent:reliableYears.length?reliableYears.filter(year=>year===window.edition).length/reliableYears.length:0,
      proposals:owned.filter(row=>row.kind!=="jukebox").length,gap:gap[0]?.value??0,repeat:albums.length-ratedWorks.length,
      concentration:ratedWorks.length?(artists[0]?.count??0)/ratedWorks.length:0,activeMonths:activeMonths.length,
      stable:activeMonths.length>=3&&Math.max(...activeMonths.map(row=>row.count))-Math.min(...activeMonths.map(row=>row.count))<=2};
    const rule=characters.find(([, ,eligible])=>eligible(signal));
    const activity=haveWork||Object.values(community).some(Boolean);
    const personality=rule?{name:rule[0],description:rule[1]}:
      albums.length>=3?{name:"Curieux du DOL",description:"Tes verdicts dessinent une sélection qui te ressemble."}:
      {name:activity?"Premiers sillons":"Piste silencieuse",description:activity?"Ton activité est visible, avec trop peu de notes album pour dégager un profil.":"Aucun événement exploitable pour cette édition."};
    const chapters:WrappedChapter[]=["intro"];
    if (ratedWorks.length||signal.proposals||receivedAlbums.length) chapters.push("albums");
    if (myTracks.length||receivedTracks.length||owned.some(row=>row.kind==="jukebox")) chapters.push("jukebox");
    if (albums.length||jukebox.length||receivedAlbums.length||receivedTracks.length) chapters.push("critique");
    if (activeMonths.length) chapters.push("chronologie");
    if (compatibility.length||reciprocal.length||receivedAlbums.length) chapters.push("relations");
    if (Object.values(community).some(Boolean)) chapters.push("communaute");
    if (activity) chapters.push("personnalite","recap");
    const topMonth=Math.max(0,...activeMonths.map(row=>row.count));
    const recap={albumsProposed:signal.proposals, albumsRated:ratedWorks.length, tracksRated:myTracks.length,
      albumVerdicts:albums.length, jukeboxVerdicts:jukebox.length, givenAverage, personality:personality.name};
    return {name:member.name,username:member.username,avatar:member.avatar,chapters,empty:!activity,scope,recap,
      distribution:Array.from({length:11},(_,index)=>({score:index/2,count:albums.filter(row=>row.score===index/2).length})),
      proposals:{classique:owned.filter(row=>row.kind==="classique").length,global:owned.filter(row=>row.kind==="global").length,
        supplemental:owned.filter(row=>row.kind==="supplémentaire").length,jukebox:owned.filter(row=>row.kind==="jukebox").length},
      totals:{...recap, verdicts:albums.length+jukebox.length,jukeboxGivenAverage:average(jukebox.map(row=>row.score)),
        receivedAverage:average(receivedAlbums.map(row=>row.score)),jukeboxReceivedAverage:average(receivedTracks.map(row=>row.score)),
        albumWords:signal.words,jukeboxWords:jukebox.reduce((sum,row)=>sum+row.words,0),
        estimatedAlbumSeconds:duration.length?duration.reduce((total,value)=>total+value,0):null,durationCoverage:duration.length,
        perfect:albums.filter(row=>row.score===5).length,low:albums.filter(row=>row.score<2.5).length,
        longestReview:longest,
        longestReviews:albums.filter(row=>row.words===longest).map(row=>({words:row.words,work:albumWorks.get(row.work)})),
        late:eligibleLate.length?late:null,deadlineCoverage:eligibleLate.length,yearCoverage:reliableYears.length},
      topAlbums:wrappedRank(ratedWorks,-1,5), worstAlbums:wrappedRank(ratedWorks,1,1), topTracks:wrappedRank(myTracks,-1,5),
      bestProposal:wrappedRank(curatedClubRates(id).filter(row=>!tracks.has(row.id)),-1,1), artists, genres, decades, gap,
      time:{activity:monthsActivity,mostActive:activeMonths.filter(row=>row.count===topMonth),drawRatings:trend,
        discoveredGenres:[...genreFirst].map(([genre,month])=>({genre,month})).sort((a,b)=>a.month.localeCompare(b.month))},
      relations:{proposers:wrappedRank(averagesFor(proposerRatings),-1,1),compatibility:wrappedRank(compatibility,-1,1),
        opposite:wrappedRank(compatibility,1,1),exchanges:wrappedRank([...group(reciprocal,row=>row.member)].flatMap(([id,rows])=>
          validMember(id)?[{id,title:names.get(id)!,value:rows.length,count:rows.length,...profiles.get(id),
            detail:`${rows.filter(row=>row.direction==="proposé").length} proposés · ${rows.filter(row=>row.direction==="reçu").length} reçus`}]:[]),-1,1),
        bestReceived:wrappedRank(averagesFor(receivedAlbums.map(row=>({member:row.member,score:row.score}))),-1,1),
        worstReceived:wrappedRank(averagesFor(receivedAlbums.map(row=>({member:row.member,score:row.score}))),1,1)},
      community,personality};
  };
  const weights=wrappedActivityWeights;
  const rawActivity=members.map(member=>{
    const id=member.id;
    return {id,title:member.name,albums:newProposals.filter(row=>row.owner===id&&row.kind!=="jukebox").length+(byAlbumMember.get(id)?.length??0),
      jukebox:newProposals.filter(row=>row.owner===id&&row.kind==="jukebox").length+(byTrackMember.get(id)?.length??0),
      memes:creations.filter(row=>row.member===id).length+memePoints.filter(row=>row.member===id).reduce((sum,row)=>sum+row.count,0),
      wheely:new Set([...runs,...records].filter(row=>row.member===id).map(row=>wrappedParisDay(row.at))).size};
  });
  const categories=Object.keys(weights) as (keyof typeof weights)[];
  const maxima=categories.map(key=>Math.max(0,...rawActivity.map(row=>row[key])));
  const weightTotal=categories.reduce((sum,key,index)=>sum+(maxima[index]>0?weights[key]:0),0);
  const activeCandidates=weightTotal?rawActivity.flatMap(row=>{
    const count=categories.reduce((sum,key)=>sum+row[key],0);
    const value=categories.reduce((sum,key,index)=>sum+(maxima[index]>0?row[key]/maxima[index]*weights[key]:0),0)*100/weightTotal;
    return count?[{id:row.id,title:row.title,value,count,...profiles.get(row.id),detail:`${row.albums} albums · ${row.jukebox} Jukebox · ${row.memes} mèmes · ${row.wheely} jours Wheely`}]:[];
  }):[];
  const memberCritics=personCandidates(new Map([...byAlbumMember].map(([id,rows])=>[id,rows.map(row=>row.score)])));
  const clubAlbums=mediaCandidates(albumRatings,albumWorks);
  const controversy=clubAlbums.flatMap(row=>{
    const grades=albumRatings.filter(rating=>rating.work===row.id).map(rating=>rating.score);
    const deviation=Math.sqrt(average(grades.map(value=>(value-row.value)**2))??0);
    return grades.length>1&&deviation>0?[{...row,value:deviation,detail:`Moyenne ${row.value.toLocaleString("fr-FR",{maximumFractionDigits:2})}/5`}]:[];
  });
  const memesById=new Map(source.memes.map(meme=>[meme.id,meme.title]));
  const memeCandidates=[...group(reactions,row=>row.meme)].map(([id,rows])=>{
    const positive=rows.filter(row=>row.value===1).length;
    const known=catalogue.memes[id];
    return {id,title:known?.title??memesById.get(id)??"Mème du club",value:rows.length,count:rows.length,
      detail:`${positive} positives · ${rows.length-positive} négatives`,
      media:known?{...blankMedia(known.title,""),cover:known.src,href:"/memes"}:undefined};
  });
  const artists=[...group(clubAlbums,row=>albumIdentityKey("",row.media.artist))].map(([id,rows])=>
    ({id,title:rows[0].media.artist,value:rows.length,count:rows.length}));
  const awards=[
    {id:"album",label:"Album de l’année",method:"Moyenne des verdicts album sur l’œuvre pendant la période.",rows:wrappedRank(clubAlbums)},
    {id:"jukebox",label:"Morceau du Jukebox de l’année",method:"Moyenne des verdicts sur le morceau pendant la période.",rows:wrappedRank(mediaCandidates(trackRatings,trackWorks))},
    {id:"prescripteur",label:"Meilleur prescripteur",method:"Une moyenne par proposition notée, puis moyenne de ces résultats. Les propres avis sont exclus.",rows:wrappedRank(personCandidates(new Map(members.map(member=>[member.id,curatedClubRates(member.id).map(row=>row.value)]))))},
    {id:"activite",label:"Membre le plus actif",method:"Albums 65 %, Jukebox 20 %, mèmes 10 %, Wheely 5 %. Catégories normalisées. Maximum de 5 réactions et commentaires par jour.",rows:wrappedRank(activeCandidates)},
    {id:"genereux",label:"Critique le plus généreux",method:"Moyenne des notes album données la plus élevée.",rows:wrappedRank(memberCritics)},
    {id:"severe",label:"Critique le plus sévère",method:"Moyenne des notes album données la plus faible.",rows:wrappedRank(memberCritics,1)},
    {id:"meme",label:"Mème de l’année",method:"Total des réactions positives et négatives des membres, une par membre et par mème.",rows:wrappedRank(memeCandidates)},
    {id:"wheely",label:"Champion Wheely",method:"Meilleurs records conservés dont la date tombe dans la période. Historique complet des parties et scores indisponible.",rows:wrappedRank(records.map(row=>({id:row.member,title:names.get(row.member)!,value:row.score,count:1,...profiles.get(row.member)})))},
    {id:"controverse",label:"Album le plus controversé",method:"Écart-type population, à partir de deux notes et d’une divergence réelle.",rows:wrappedRank(controversy)},
    {id:"artiste",label:"Artiste de l’année",method:"Nombre d’albums distincts évalués pour cet artiste.",rows:wrappedRank(artists)},
  ];
  const timeline=[
    ...unique(source.entries.filter(row=>row.at&&inPeriod(row.at,window)),row=>String(row.draw))
      .map(row=>({kind:"tirage",title:`Tirage ${row.draw}`,at:row.at!})),
    ...members.filter(row=>inPeriod(row.at,window)).map(row=>({kind:"profil",title:row.name,at:row.at})),
    ...records.map(row=>({kind:"wheely",title:`${names.get(row.member)} · ${row.score} points`,at:row.at})),
  ].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  return {people:Object.fromEntries(members.map(member=>[member.id,personal(member)])),collective:{scope,awards,timeline,weights}};
}

export type WrappedSnapshot = ReturnType<typeof calculateWrapped>;
export type WrappedPersonal = WrappedSnapshot["people"][string];
export type WrappedCollective = WrappedSnapshot["collective"];
