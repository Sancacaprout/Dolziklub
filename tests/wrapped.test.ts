import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wrappedCalendar } from "../src/lib/wrapped-calendar";
import { wrappedFixture } from "../src/lib/wrapped-fixtures";
import { calculateWrapped, wrappedCompatibility, wrappedRank } from "../src/lib/wrapped-statistics";

const first=wrappedCalendar(2026,new Date("2026-12-14T22:59:59Z"));
const year={edition:2026,from:first.from,until:first.opens};
test("uses Paris midnight and keeps the first edition historical",()=>{
  assert.equal(first.from,null);
  assert.equal(first.opens,"2026-12-14T23:00:00.000Z");
  assert.equal(first.phase,"countdown");
  assert.equal(wrappedCalendar(2026,new Date("2026-12-14T23:00:00Z")).phase,"open");
  assert.equal(wrappedCalendar(2026,new Date("2026-12-31T22:59:59Z")).phase,"open");
  assert.equal(wrappedCalendar(2026,new Date("2026-12-31T23:00:00Z")).phase,"archived");
  assert.equal(wrappedCalendar(2027).from,"2026-12-31T23:00:00.000Z");
  assert.equal(wrappedCalendar(2026,new Date("2026-11-30T23:00:00Z")).phase,"countdown");
});
test("counts a global proposal once, a verdict once, and distinct albums independently",()=>{
  const {source,catalogue}=wrappedFixture("active",2026,"Moi");
  source.albums.push({...source.albums[0]});
  source.entries[2].title=source.entries[0].title;
  source.entries[2].artist=source.entries[0].artist;
  source.entries[2].archive=source.entries[0].archive;
  const snapshot=calculateWrapped(source,catalogue,year);
  assert.equal(snapshot.people["fake-2"].proposals.global,4);
  assert.equal(snapshot.people["fake-0"].totals.albumVerdicts,4);
  assert.equal(snapshot.people["fake-0"].totals.albumsRated,3);
  assert.equal(snapshot.people["fake-0"].totals.jukeboxVerdicts,1);
  assert.equal(snapshot.people["fake-0"].totals.late,0);
});
test("includes a new bonus verdict on a previous year’s album without counting a new proposal",()=>{
  const {source,catalogue}=wrappedFixture("light",2026,"Moi");
  source.albums[0].at="2027-01-02T10:00:00Z";
  source.members[0].at="2026-03-01T10:00:00Z";
  const time=wrappedCalendar(2027,new Date("2027-12-16T00:00:00Z"));
  const old=calculateWrapped(source,catalogue,{edition:2026,from:null,until:first.ends});
  const next=calculateWrapped(source,catalogue,{edition:2027,from:time.from,until:time.until});
  assert.equal(old.people["fake-0"].recap.albumVerdicts,0);
  assert.equal(next.people["fake-0"].recap.albumVerdicts,1);
  assert.equal(next.people["fake-2"].proposals.global,0);
  assert.match(next.people["fake-2"].bestProposal[0].detail!,/antérieure/);
});
test("keeps ties, signal strength, limited duration coverage and true empty states",()=>{
  const a=new Map([["shared",2.5]]);
  assert.deepEqual(wrappedCompatibility(a,new Map([["shared",4]])),{value:70,count:1});
  assert.equal(wrappedCompatibility(a,new Map([["other",4]])),null);
  const tie=wrappedRank([{id:"a",title:"A",value:5,count:1},{id:"b",title:"B",value:5,count:2}],-1,1);
  assert.deepEqual(tie.map(row=>row.rank),[1,1]);
  const {source,catalogue}=wrappedFixture("missing",2026,"Moi");
  assert.equal(calculateWrapped(source,catalogue,year).people["fake-0"].totals.estimatedAlbumSeconds,null);
  const empty=wrappedFixture("empty",2026,"Moi");
  const result=calculateWrapped(empty.source,empty.catalogue,year);
  assert.deepEqual(result.people["fake-0"].chapters,["intro"]);
  assert.ok(result.collective.awards.every(award=>!award.rows.length));
});
test("does not consume Tribunal sources or give direct client access to Wrapped tables",()=>{
  const path=readFileSync("src/lib/wrapped-server.ts","utf8");
  const rpc=readFileSync("src/app/api/wrapped/route.ts","utf8");
  assert.doesNotMatch(path,/tribunal/i);
  assert.match(rpc,/getAdminAccess/);
  assert.match(rpc,/sameOrigin\(request\)/);
  assert.match(rpc,/wrappedEnabled\(\)/);
});
