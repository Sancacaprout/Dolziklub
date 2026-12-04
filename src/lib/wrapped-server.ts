import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { albums } from "@/data/albums";
import { getMemberByIdentity } from "@/data/members";
import { memes } from "@/data/memes";
import { albumIdentityKey } from "@/lib/album-live-sync";
import { getPublishedProfileTheme } from "@/lib/profile-theme-server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { calculateWrapped, type WrappedCatalogue, type WrappedCollective, type WrappedPersonal, type WrappedProgress,
  type WrappedSnapshot, type WrappedSource } from "./wrapped-statistics";
import { validWrappedEdition, wrappedCalendar, wrappedEnabled, wrappedFirstEdition, wrappedParisDay, wrappedVersion } from "./wrapped-calendar";

const catalogue:WrappedCatalogue={
  albums:Object.fromEntries(albums.flatMap(album=>{
    const media={title:album.title,artist:album.artist,cover:album.cover,year:album.releaseYear,
      genres:album.genres,duration:null,href:`/albums/${album.slug}`,
      bestTrack:album.bestTrack.title?{title:album.bestTrack.title,url:album.bestTrack.url}:undefined};
    return [[album.id,media],[albumIdentityKey(album.title,album.artist),media]];
  })),
  memes:Object.fromEntries(memes.map(meme=>[meme.id,{title:meme.title,src:meme.src}])),
};
const staticMemes=Object.keys(catalogue.memes);
const memberIdPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const validWrappedMember=(value:unknown):value is string=>typeof value==="string"&&memberIdPattern.test(value);
export const wrappedPrivateHeaders={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow"};

async function rpc<T>(name:string, args:Record<string,unknown>) {
  const {data,error}=await (getSupabaseAdmin() as SupabaseClient).rpc(name,args);
  if (error) throw new Error("Données Wrapped indisponibles.");
  return data as T;
}

async function compute(edition:number, until:string) {
  const calendar=wrappedCalendar(edition);
  const source=await rpc<WrappedSource>("wrapped_events",{p_from:calendar.from,p_until:until,p_static_memes:staticMemes});
  const supabase=getSupabaseAdmin() as SupabaseClient;
  const {data:directoryProfiles}=await supabase.from("member_public_profiles").select("username,avatar_path");
  const avatars=new Map((directoryProfiles??[]).flatMap(profile=>typeof profile.avatar_path==="string"
    ? [[profile.username,supabase.storage.from("member-avatars").getPublicUrl(profile.avatar_path).data.publicUrl]] : []));
  const members=source.members.map(member=>{
    const directory=getMemberByIdentity(member.username);
    return {...member,avatar:avatars.get(member.username),profileHref:directory?`/membres/${directory.slug}`:undefined};
  });
  return calculateWrapped({...source,members},catalogue,{edition,from:calendar.from,until});
}

type Meta = { opening:boolean; cutoff:string; refreshed:string; final:boolean };
type Stored<T> = {cutoff:string; refreshed:string; version:number; final:boolean; data:T|null; progress:WrappedProgress|null};
const building=new Map<number,Promise<void>>();

async function publish(edition:number, opening:boolean, cutoff:string, payload:WrappedSnapshot, repair?:{actor:string;reason:string}) {
  await rpc("wrapped_publish",{p_edition:edition,p_opening:opening,p_cutoff:cutoff,p_version:wrappedVersion,p_payload:payload,
    ...(repair&&{p_repair_actor:repair.actor,p_reason:repair.reason})});
}

export function ensureWrapped(edition:number, now:Date=new Date()) {
  const existing=building.get(edition);
  if (existing) return existing;
  const calendar=wrappedCalendar(edition,now);
  if (calendar.phase!=="open"&&calendar.phase!=="archived") return Promise.resolve();
  const task=(async()=>{
    const metadata=await rpc<Meta[]>("wrapped_snapshot_meta",{p_edition:edition});
    const result=metadata.find(item=>!item.opening);
    if (result?.final) return;
    if (!metadata.some(item=>item.opening)) await publish(edition,true,calendar.opens,await compute(edition,calendar.opens));
    if (calendar.phase==="archived"||!result||wrappedParisDay(result.refreshed)!==wrappedParisDay(now)) {
      await publish(edition,false,calendar.until,await compute(edition,calendar.until));
      if (calendar.phase==="open") await rpc<number>("wrapped_notify",{p_edition:edition});
    }
  })().finally(()=>building.delete(edition));
  building.set(edition,task);
  return task;
}

export async function wrappedLastRefresh(edition:number) {
  const metadata=await rpc<Meta[]>("wrapped_snapshot_meta",{p_edition:edition});
  return metadata.find(item=>!item.opening)?.refreshed??null;
}

export async function maintainWrapped(now:Date=new Date()) {
  if (!wrappedEnabled()) return;
  const current=Number(wrappedParisDay(now).slice(0,4));
  const previous=current-1;
  if (previous>=wrappedFirstEdition&&wrappedParisDay(now).slice(5,7)==="01") await ensureWrapped(previous,now);
  if (wrappedCalendar(current,now).phase==="open") await ensureWrapped(current,now);
}

export async function wrappedTheme(data:WrappedPersonal|WrappedCollective|null|undefined) {
  return getPublishedProfileTheme(data&&"username" in data?data.username:null).catch(()=> "dol-ziklub" as const);
}

export function readWrapped(edition:number, actor:string, owner:string, view:"personal"|"collective") {
  return rpc<Stored<WrappedPersonal|WrappedCollective>|null>("wrapped_read",{
    p_edition:edition,p_actor:actor,p_owner:owner,p_collective:view==="collective",
  });
}

export async function previewWrapped(edition:number, actor:string, owner:string, view:"personal"|"collective") {
  if (view==="personal"&&owner!==actor) {
    const shared=await readWrapped(edition,actor,owner,"personal");
    return shared?.data ? shared : null;
  }
  const real=await readWrapped(edition,actor,owner,view);
  if (real?.final) return real;
  const calendar=wrappedCalendar(edition);
  const payload=await compute(edition,calendar.until);
  return {cutoff:calendar.until,refreshed:new Date().toISOString(),version:wrappedVersion,final:false,
    data:view==="collective"?payload.collective:payload.people[owner]??null,progress:null};
}

export async function wrappedRoster() {
  const {data,error}=await (getSupabaseAdmin() as SupabaseClient).from("member_profiles").select("id,display_name").order("display_name");
  if (error) throw new Error("Liste des membres indisponible.");
  return (data??[]).map(member=>({id:member.id as string,name:member.display_name as string}));
}

export function writeWrappedPreference(edition:number, member:string, setting:{shared?:boolean;chapter?:string;opened?:boolean}) {
  return rpc("wrapped_preference",{p_edition:edition,p_member:member,p_shared:setting.shared??null,
    p_chapter:setting.chapter??null,p_opened:setting.opened??false});
}

export async function repairWrapped(edition:number,actor:string,reason:string) {
  if (!wrappedEnabled()||!validWrappedEdition(edition)||wrappedCalendar(edition).phase!=="archived") return false;
  const calendar=wrappedCalendar(edition);
  const meta=await rpc<Meta[]>("wrapped_snapshot_meta",{p_edition:edition});
  if (!meta.some(item=>item.final)) return false;
  await publish(edition,false,calendar.ends,await compute(edition,calendar.ends),{actor,reason});
  return true;
}
