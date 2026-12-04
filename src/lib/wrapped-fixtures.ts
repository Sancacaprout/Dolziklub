import type { WrappedCatalogue, WrappedSource } from "./wrapped-statistics";

export const wrappedFixtureModes=["active","light","empty","ties","missing"] as const;
export type WrappedFixtureMode=typeof wrappedFixtureModes[number];

export function wrappedFixture(mode:WrappedFixtureMode, year:number, memberName:string) {
  const people=["Membre simulé","Sam","Noé"].map((name,index)=>({
    id:`fake-${index}`,name:index===0?memberName:name,username:`simulation-${index}`,at:`${year}-04-01T10:00:00Z`,
  }));
  const time=`${year}-11-14T16:00:00Z`;
  const source:WrappedSource={members:people,entries:[],albums:[],extras:[],tracks:[],verdicts:[],memes:[],reactions:[],comments:[],runs:[],records:[]};
  const catalogue:WrappedCatalogue={albums:{},memes:{}};
  const count=mode==="empty"?0:mode==="light"?1:4;
  for (let index=0;index<count;index++) {
    const title=index===0&&mode==="active"?"Disque fictif aux longues légendes et aux prises de studio retrouvées dans les archives":`Disque fictif ${index+1}`,artist=`Groupe fictif ${index%2+1}`,archive=`archive-simu-${index}`;
    const occurrence=`global:${index+1}`,ref=`demo-${index}`,known=mode!=="missing"&&index%3!==2;
    const pictures=["1.6 Live - TIF.png","15th Anniversary Best - Maiko Fujita.png","Black Sunday - Cypress Hill.png","6 Feet Beneath the Moon - King Krule.png"];
    catalogue.albums[archive]={title,artist,cover:mode==="active"?`/covers/${encodeURIComponent(pictures[index])}`:null,href:null,
      year:known?1973+index*10:null,genres:known?["Soul","Rock"]:[],duration:known?2350+index*120:null};
    const width=mode==="light"?1:2;
    for (let listener=0;listener<width;listener++) {
      const entry=`${ref}-${listener}`;
      source.entries.push({id:entry,draw:index+1,occurrence,kind:"global",at:time,deadline:time,
        listener:`fake-${listener}`,proposer:"fake-2",title,artist,archive,year:null,genres:null});
      source.albums.push({occurrence,reference:entry,member:`fake-${listener}`,rating:mode==="ties"?4:4-index/2+listener/2,
        at:time,deadline:time,words:150+index*100});
    }
  }
  if (count>1) {
    source.tracks.push({id:"j-simulation",track_id:123,proposer:"fake-1",isrc:null,title:"Titre fictif",artist:"Groupe fictif",cover:null,at:time});
    source.verdicts.push({occurrence:"j-simulation",member:"fake-0",rating:4.5,at:time,window:time,words:40});
    source.memes.push({id:"m-simulation",member:"fake-0",at:time,title:"Mème fictif"});
    source.reactions.push({meme:"m-simulation",member:"fake-1",at:time,value:1});
    source.records.push({member:"fake-1",at:time,score:3800});
    source.runs.push({member:"fake-1",at:time});
  }
  return {source,catalogue};
}
