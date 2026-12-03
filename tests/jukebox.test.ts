import test from "node:test";
import assert from "node:assert/strict";
import { deezerTrackId, jukeboxDistinctions, type JukeboxResult } from "../src/lib/jukebox";
import { renderClubMail } from "../src/lib/club-email/templates";

function row(id:string, count:number, average:number|null, spread:number|null): JukeboxResult {
  return {id,count,average,spread,slot:"2026-12-04",week:"2026-11-30",start:"",end:"",
    owner:{name:"Membre",username:null,avatarPath:null},own:false,state:"booked",track:null,note:null};
}
test("a missing verdict never ranks, one verdict can win, and ties keep every winner",()=>{
  const results=jukeboxDistinctions([row("empty",0,null,null),row("one",1,5,0),row("perfect",2,5,0),row("mixed",4,3.5,1.5)]);
  assert.deepEqual(results.weekly.map(r=>r.id),["one","perfect"]);
  assert.deepEqual(results.perfect.map(r=>r.id),["one","perfect"]);
  assert.deepEqual(results.favorite.map(r=>r.id),["mixed"]);
  assert.deepEqual(results.divided.map(r=>r.id),["mixed"]);
  assert.deepEqual(results.agreed.map(r=>r.id),["perfect"]);
  assert.deepEqual(jukeboxDistinctions([row("empty",0,null,null)]),{weekly:[],favorite:[],divided:[],agreed:[],perfect:[]});
});
test("only canonical Deezer track links are parsed",()=>{
  assert.equal(deezerTrackId("https://www.deezer.com/fr/track/3135553?origin=share"),3135553);
  assert.equal(deezerTrackId("https://www.deezer.com/fr/album/302127"),null);
  assert.equal(deezerTrackId("https://www.deezer.com.evil.example/fr/track/3135553"),null);
  assert.equal(deezerTrackId("https://user@www.deezer.com/fr/track/3135553"),null);
  assert.equal(deezerTrackId("https://www.deezer.com/fr/track/3135553/second"),null);
});
test("the optional Jukebox email uses the club layout and real programme details",()=>{
  const mail=renderClubMail("Alex",[{type:"jukebox",title:"One More Time",artist:"Daft Punk",proposer:"Dod",
    href:"/jukebox?morceau=known",cover:"https://cdn-images.dzcdn.net/example.jpg"}]);
  assert.match(mail.subject,/Nouveau morceau du Jukebox/);
  assert.match(mail.textContent,/One More Time.*Daft Punk.*Dod/);
  assert.match(mail.htmlContent,/\/notifications\/dol-ziklub-logo\.png/);
  assert.match(mail.htmlContent,/https:\/\/dolziklub.vercel.app\/jukebox\?morceau=known/);
});
