import "server-only";
import { unstable_cache } from "next/cache";
import { searchDeezerTracks } from "@/lib/deezer-catalog";
import { deezerTrackId } from "@/lib/jukebox";
import { refreshJukeboxPreview } from "@/lib/jukebox-server";
import type { WrappedCollective, WrappedPersonal } from "./wrapped-statistics";
import type { WrappedExcerpt } from "./wrapped-design";

const findTrack=unstable_cache(async (title:string,artist:string,album:string)=>{
  const ids=[...new Set((await searchDeezerTracks(title,artist,album)).map(track=>track.id))];
  return ids.length===1?ids[0]:null;
},["wrapped-deezer-exact-track"],{revalidate:86_400});

function officialLink(input:string|null|undefined) {
  if (!input) return null;
  try {
    const url=new URL(input);
    return url.protocol==="https:"&&["deezer.com","www.deezer.com","link.deezer.com","music.youtube.com","www.youtube.com","youtu.be"].includes(url.hostname)
      && !url.username&&!url.password&&!url.port ? url.href : null;
  } catch { return null; }
}

export async function wrappedAudio(data:WrappedPersonal|WrappedCollective) {
  const jukebox=("topTracks" in data?data.topTracks:data.awards.find(award=>award.id==="jukebox")?.rows??[]).slice(0,2);
  const albums=("topAlbums" in data?data.topAlbums:data.awards.find(award=>award.id==="album")?.rows??[])
    .filter(row=>row.media?.bestTrack).slice(0,2);
  const candidates=[
    ...jukebox.flatMap(row=>row.media?.trackId ? [{title:row.title,artist:row.media.artist,id:row.media.trackId,href:null,album:null}] : []),
    ...albums.flatMap(row=>row.media?.bestTrack ? [{title:row.media.bestTrack.title,artist:row.media.artist,
      id:deezerTrackId(row.media.bestTrack.url??""),href:officialLink(row.media.bestTrack.url),album:row.media.title}] : []),
  ];
  const checked=await Promise.all(candidates.map(async (candidate):Promise<WrappedExcerpt>=>{
    const {title,artist}=candidate;
    const id=candidate.id??(candidate.album?await findTrack(title,artist,candidate.album).catch(()=>null):null);
    const result=id?await refreshJukeboxPreview(id).catch(()=>null):null;
    return {id,title,artist,source:result?.preview??null,href:id?`https://www.deezer.com/track/${id}`:candidate.href};
  }));
  return [...new Map(checked.map(data=>[data.id??`${data.title}|${data.artist}`,data])).values()];
}
