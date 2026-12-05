import test from "node:test";
import assert from "node:assert/strict";
import { deezerTrackId, formatJukeboxTime, formatJukeboxWeek, jukeboxCalendarDay, jukeboxDistinctions, visibleJukeboxTrack, type JukeboxResult, type JukeboxTrack } from "../src/lib/jukebox";
import { acceleratedBroadcastMs, acceleratedWeekSnapshot, editAcceleratedReview, editTestReview, finishAcceleratedTransition, generateSundayReviews, simulateJukebox, startAcceleratedWeek, testJukeboxDetail, tickAcceleratedWeek } from "../src/lib/jukebox-simulation";
import { deezerReleaseYear, dominantJukeboxColors, jukeboxContrast, jukeboxDisc, jukeboxTheme } from "../src/lib/jukebox-appearance";
import { jukeboxVisualTheme, surfaceTextureProps } from "../src/lib/jukebox-visual-theme";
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


function testTrack(id: number): JukeboxTrack {
  return { id, title: "Test " + id, artist: "Test", album: null, duration: null, cover: null, preview: null, year: null, isrc: null };
}

test("test schedule opens an active track, counts down, closes verdicts, and simulates empty and full weeks", () => {
  const first = testTrack(1);
  const empty = simulateJukebox("empty", [first], {});
  assert.equal(empty.schedule.length, 6);
  assert.equal(empty.archive.length, 0);
  assert.equal(empty.schedule.filter(slot => slot.status === "active").length, 0);

  const full = simulateJukebox("full", [first], {});
  assert.equal(full.schedule.filter(slot => slot.status === "reserved" || slot.status === "active").length, 6);
  assert.equal(full.nextSlot, null);

  const ending = simulateJukebox("ending", [first], {});
  const active = ending.schedule.find(slot => slot.status === "active");
  assert.ok(active);
  assert.equal(Date.parse(active.end) - Date.parse(ending.now), 15_000);
  assert.equal(testJukeboxDetail(ending.archive[0], ending.now, {})?.canReview, true);

  const ended = simulateJukebox("ended", [first], {});
  assert.equal(ended.schedule.some(slot => slot.status === "active"), false);
  assert.equal(testJukeboxDetail(ended.archive[0], ended.now, {})?.canReview, false);
});

test("test verdict edits stay per track and produce the actual Sunday distinctions", () => {
  const first = testTrack(1);
  const second = testTrack(2);
  const sample = editTestReview([], "sample");
  const rated = editTestReview(sample, "saveReview", 3, "  Avis test  ");
  const edited = editTestReview(rated, "saveReview", 5, "Modifié");
  assert.equal(rated[1].comment, "Avis test");
  assert.equal(edited.length, 2);
  assert.deepEqual(editTestReview(edited, "deleteReview"), sample);
  const sunday = simulateJukebox("sunday", [first, second], { 1: edited });
  assert.equal(sunday.sunday, true);
  assert.equal(sunday.schedule.some(slot => slot.status === "active"), false);
  assert.deepEqual(sunday.archive.map(row => [row.count, row.average, row.spread]), [[2,5,0],[0,null,null]]);
  assert.deepEqual(jukeboxDistinctions(sunday.archive).weekly.map(row => row.track?.id), [1]);
});


test("the three-track Sunday uses its selected slots and real distinctions", () => {
  const tracks = [testTrack(1), testTrack(2), testTrack(3)];
  const verdicts = generateSundayReviews(tracks, false);
  const sunday = simulateJukebox("sundayThree", tracks, verdicts);
  assert.deepEqual(sunday.schedule.slice(0, 3).map(slot => slot.entry?.track?.id), [1, 2, 3]);
  assert.ok(sunday.schedule.slice(0, 3).every(slot => slot.status === "ended"));
  assert.deepEqual(jukeboxDistinctions(sunday.archive).perfect.map(entry => entry.track?.id), [1]);
  assert.deepEqual(jukeboxDistinctions(sunday.archive).favorite.map(entry => entry.track?.id), [2]);
  assert.ok(sunday.archive.every(entry => !testJukeboxDetail(entry, sunday.now, verdicts)?.canReview));
  const empty = simulateJukebox("sundayThree", tracks, {});
  assert.ok(empty.archive.every(entry => entry.count === 0 && entry.average === null));
  assert.deepEqual(jukeboxDistinctions(empty.archive).weekly, []);
});

test("the accelerated week keeps the Paris boundaries, reveals votes in order, and closes with real awards", () => {
  const tracks = [testTrack(1), testTrack(2), testTrack(3)];
  let run = startAcceleratedWeek(tracks, 1);
  assert.deepEqual(run, startAcceleratedWeek(tracks, 1));
  assert.notDeepEqual(run.plan, startAcceleratedWeek(tracks, 2).plan);
  const day = () => acceleratedWeekSnapshot(run, tracks);
  const programme = () => simulateJukebox("accelerated", tracks, day().reviews, day().now);
  const boundaries = ["lundi 5 janvier à 00 h", "mercredi 7 janvier à 00 h", "vendredi 9 janvier à 00 h"];
  for (const [step, track] of tracks.entries()) {
    assert.equal(run.phase, "transition");
    assert.equal(formatJukeboxTime(day().now), boundaries[step]);
    assert.deepEqual(day().reviews[track.id], []);
    assert.equal(programme().schedule.find(slot => slot.status === "active")?.entry?.track?.id, track.id);
    assert.equal(programme().archive.length, step + 1);
    assert.equal(tickAcceleratedWeek(run, acceleratedBroadcastMs), run);
    run = finishAcceleratedTransition(run);
    const paused = { ...run, paused: true };
    assert.equal(tickAcceleratedWeek(paused, acceleratedBroadcastMs), paused);
    assert.equal(editAcceleratedReview(paused, track.id, "sample"), paused);
    run = tickAcceleratedWeek(run, 4_000);
    assert.equal(day().reviews[track.id].length, 1);
    if (step === 0) {
      run = editAcceleratedReview(run, track.id, "sample");
      assert.equal(editAcceleratedReview(run, track.id, "sample"), run);
    }
    run = tickAcceleratedWeek(run, acceleratedBroadcastMs - 4_000);
  }
  assert.equal(formatJukeboxTime(day().now), "dimanche 11 janvier à 00 h");
  assert.equal(programme().sunday, true);
  assert.equal(programme().schedule.some(slot => slot.status === "active"), false);
  assert.deepEqual(tracks.map(track => day().reviews[track.id].length), [6, 6, 4]);
  for (const track of tracks) {
    const reviews = day().reviews[track.id];
    assert.equal(reviews.length, new Set(reviews.map(review => review.author.name)).size);
    assert.ok(reviews.every(review => Number.isInteger(review.rating * 2) && review.rating >= 0 && review.rating <= 5 && review.comment && review.at));
    assert.deepEqual(reviews, [...reviews].sort((a, b) => a.at!.localeCompare(b.at!)));
  }
  const awards = jukeboxDistinctions(programme().archive);
  assert.equal(awards.weekly[0].track?.id, 1);
  assert.deepEqual(awards.favorite.map(row => row.track?.id), [2, 1]);
  assert.equal(awards.divided[0].track?.id, 2);
  assert.equal(awards.agreed[0].track?.id, 3);
  assert.deepEqual(awards.perfect, []);
  run = finishAcceleratedTransition(run);
  assert.equal(run.phase, "recap");
  assert.equal(tickAcceleratedWeek(run, acceleratedBroadcastMs), run);
});

test("the medium follows the selected Deezer edition date and has no invented fallback", () => {
  assert.equal(jukeboxDisc(deezerReleaseYear("1999-12-31")), "vinyl");
  assert.equal(jukeboxDisc(deezerReleaseYear("2000-01-01")), "cd");
  assert.equal(jukeboxDisc(deezerReleaseYear("2000-02-29")), "cd");
  for (const value of [null, "", "2000-02-30", "0000-00-00", "1999"]) {
    assert.equal(jukeboxDisc(deezerReleaseYear(value)), null);
  }
  assert.equal(jukeboxDisc(Number.NaN), null);
});

test("dominant colors preserve neutrals and ignore a tiny saturated detail", () => {
  const pixels=Uint8Array.from([
    ...Array.from({length:159},()=>[162,18,24]).flat(),
    ...Array.from({length:95},()=>[12,12,12]).flat(),
    ...Array.from({length:45},()=>[245,245,245]).flat(),
    0,255,255,
  ]);
  const colors=dominantJukeboxColors(pixels);
  assert.equal(colors[0],"#a21218");
  assert.deepEqual(new Set(colors),new Set(["#a21218", "#0c0c0c", "#f5f5f5"]));
});

test("the generated palette keeps text readable on dark, light and neutral covers", () => {
  assert.equal(jukeboxTheme([]),null);
  assert.equal(jukeboxTheme(["#000"]) ,null);
  const dark=jukeboxTheme(["#a21218","#0c0c0c","#f5f5f5"]);
  const light=jukeboxTheme(["#f8f6f1","#ff9999","#bbbbbb"]);
  assert.ok(dark?.dark);
  assert.ok(light && !light.dark);
  assert.notEqual(dark.base,light.base);
  const palettes=[dark,light,jukeboxTheme(["#777777"]),jukeboxTheme(["#ff0000","#00ff00","#0000ff"])];
  for (const theme of palettes) {
    assert.ok(theme);
    for (const background of [theme.base,theme.edge,theme.glow,theme.halo,theme.flare,theme.surface,theme.reader,theme.shell]) {
      assert.ok(jukeboxContrast(theme.text,background)>=4.5);
      assert.ok(jukeboxContrast(theme.muted,background)>=4.5);
      assert.ok(jukeboxContrast(theme.accent,background)>=4.5);
      assert.ok(jukeboxContrast(theme.signature,background)>=4.5);
    }
    assert.ok(jukeboxContrast(theme.onAccent,theme.accent)>=4.5);
    assert.ok(jukeboxContrast(theme.title,theme.reader)>=4.5);
    assert.ok(jukeboxContrast(theme.artist,theme.reader)>=4.5);
  }
});

test("cover art drives separate layout, texture, typography and transport choreography", () => {
  const covers = [
    ["#15152c","#9f3269","#6c6bac","#948cac","#b3a4ab"],
    ["#d85730","#df8252","#ead5ae","#672c18","#bb723b"],
    ["#191919","#747474","#d9d9d9"],
  ];
  const themes = covers.map(palette => jukeboxVisualTheme(palette));
  for (const role of ["signature-font", "artist-font", "cover-shadow", "reader-radius", "play-radius", "meter-motion", "cover-motion"]) {
    assert.ok(new Set(themes.map(theme => Object.entries(theme.vars).find(([name]) => name === "--jb-" + role)?.[1])).size >= 2, role);
  }
  for (const [index,theme] of themes.entries()) {
    assert.equal(jukeboxVisualTheme([...covers[index]]),theme);
    assert.ok(theme.motion.outgoing > theme.motion.close + theme.motion.hide);
    const handoff = theme.motion.outgoing + theme.motion.incoming;
    assert.ok(handoff >= 5_000 && handoff <= 7_000);
    assert.ok(theme.motion.incoming > theme.motion.delay + theme.motion.cover + theme.motion.disc);
  }
  assert.equal(jukeboxVisualTheme(["not-a-color"]).family,"dol");
});

test("optional decorations follow stable track choices without changing the broadcast choreography", () => {
  const palette = ["#d85730","#df8252","#ead5ae","#672c18","#bb723b"];
  const themes = Array.from({ length: 12 }, (_, index) => jukeboxVisualTheme(palette, index + 1));
  assert.ok(new Set(themes.map(theme => theme.decorations.signature)).size >= 3);
  assert.ok(themes.some(theme => theme.decorations.signature === "none" && theme.vars["--jb-ornament-content"] === "none"));
  assert.ok(themes.some(theme => theme.vars["--jb-ornament-reveal"] !== "none"));
  for (const [index,theme] of themes.entries()) {
    assert.equal(jukeboxVisualTheme([...palette], index + 1),theme);
    assert.deepEqual(theme.motion,themes[0].motion);
    assert.deepEqual(theme.colors,themes[0].colors);
  }
  assert.ok(Object.values(jukeboxVisualTheme().decorations).every(value => value === "none"));
});


test("interior textures leave quiet covers smooth and never stack parent and child textures", () => {
  const varied = [
    ["#AA531A","#F8DC92","#5C2614","#FFF4D8"],
    ["#84ABDF","#DAEAF4","#28446A","#F2F9FF"],
    ["#17182D","#8756BC","#F8BAE3","#33398A"],
    ["#212121","#EEEEEE","#8C8C8C"],
  ];
  const seen = new Set<string>();
  let total = 0, textured = 0, empty = 0, withFeature = 0, withReader = 0;
  for (const palette of varied) for (let id = 1; id <= 70; id++) {
    const theme = jukeboxVisualTheme(palette, id);
    assert.deepEqual(theme.surfaces, jukeboxVisualTheme([...palette], id).surfaces);
    const { feature, information, reader, album, metadata, description, details } = theme.surfaces;
    if (feature.variant !== "none") {
      withFeature++;
      assert.equal(reader.variant, "none");
      assert.equal(information.variant, "none");
    }
    if (reader.variant !== "none") withReader++;
    if (album.variant !== "none") assert.equal(metadata.variant, "none");
    if (description.variant !== "none") assert.equal(details.variant, "none");
    const surfaces = Object.values(theme.surfaces);
    if (surfaces.every(surface => surface.variant === "none")) empty++;
    for (const surface of surfaces) {
      total++;
      if (surface.variant === "none") continue;
      textured++;
      seen.add(surface.variant);
      assert.ok(surface.opacity >= .02 && surface.opacity <= .07);
      assert.match(surface.color, /^#[a-f0-9]{6}$/i);
    }
    assert.deepEqual(surfaceTextureProps(theme,"feature",false), {});
  }
  assert.ok(textured / total > .17 && textured / total < .4);
  assert.ok(empty > 0 && withFeature > 0 && withReader > 0);
  assert.equal(seen.size, 8);
  assert.ok(Object.values(jukeboxVisualTheme(["#171717","#222222"], "quiet").surfaces).every(surface => surface.variant === "none"));
  assert.ok(Object.values(jukeboxVisualTheme().surfaces).every(surface => surface.variant === "none"));
});

test("programme dates use Paris time and French week boundaries",()=>{
  assert.equal(formatJukeboxWeek("2026-11-30"),"Du 30 novembre au 6 décembre 2026");
  assert.equal(formatJukeboxWeek("2026-12-07"),"Du 7 au 13 décembre 2026");
  assert.equal(formatJukeboxWeek("2026-12-28"),"Du 28 décembre 2026 au 3 janvier 2027");
  assert.deepEqual(jukeboxCalendarDay("2026-12-02"),{weekday:"mercredi",day:"2",month:"décembre"});
  assert.equal(formatJukeboxTime("2026-03-29T22:00:00Z"),"lundi 30 mars à 00 h");
});

test("programme cards keep a future title private and show the owner's cover",()=>{
  const track={...testTrack(2022),cover:"https://cdn-images.dzcdn.net/example.jpg"};
  const active=simulateJukebox("full",[track],{}).schedule[0];
  const entry={...active.entry!,own:false};
  const reserved={...active,status:"reserved" as const,entry};
  assert.equal(visibleJukeboxTrack({...reserved,entry:null},false),null);
  assert.equal(visibleJukeboxTrack(reserved,false),null);
  assert.equal(visibleJukeboxTrack(reserved,true),track);
  assert.equal(visibleJukeboxTrack({...reserved,entry:{...entry,own:true}},false),null);
  assert.equal(visibleJukeboxTrack(active,false),track);
  assert.equal(jukeboxDisc(deezerReleaseYear("2022-03-18")),"cd");
});

test("rich artwork keeps minority accents while grayscale art stays grayscale", () => {
  const tones = [
    { rgb:[40,40,40], pixels:600 }, { rgb:[235,235,235], pixels:150 },
    { rgb:[192,192,192], pixels:70 }, { rgb:[230,50,80], pixels:55 },
    { rgb:[59,138,201], pixels:45 }, { rgb:[223,178,51], pixels:35 },
    { rgb:[132,70,169], pixels:30 }, { rgb:[62,171,126], pixels:15 },
    { rgb:[255,0,255], pixels:1 },
  ];
  const image=new Uint8Array(tones.flatMap(({rgb,pixels})=>Array.from({length:pixels},()=>rgb).flat()));
  const colors=dominantJukeboxColors(image);
  assert.equal(colors.length,8);
  assert.equal(colors[0],"#282828");
  assert.ok(colors.includes("#3eab7e"));
  assert.ok(!colors.includes("#ff00ff"));

  const monochrome=jukeboxTheme(["#171717","#848484","#ebebeb"]);
  assert.ok(monochrome);
  assert.equal(monochrome.tone,"mono");
  assert.notEqual(jukeboxTheme(["#f8f6f1","#d85730","#df8252","#ead5ae"])?.tone,monochrome.tone);
  for (const [role,value] of Object.entries(monochrome)) {
    if (role==="tone" || typeof value!=="string") continue;
    assert.match(value,/^#([a-f0-9]{2})\1\1$/);
  }
  assert.notEqual(monochrome.title,monochrome.artist);
});
