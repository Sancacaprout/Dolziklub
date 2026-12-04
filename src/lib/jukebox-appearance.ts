type RGB = [number, number, number];

export function deezerReleaseYear(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + "T00:00:00Z");
  const year = Number(value.slice(0,4));
  return Number.isFinite(time) && year >= 1800 && new Date(time).toISOString().slice(0,10) === value ? year : null;
}

export function jukeboxDisc(year: unknown) {
  if (typeof year !== "number" || !Number.isInteger(year) || year < 1800 || year > 9999) return null;
  return year < 2000 ? "vinyl" : "cd";
}

const hex = (rgb: RGB) => "#" + rgb.map(channel => Math.round(channel).toString(16).padStart(2,"0")).join("");
const mix = (a: RGB,b: RGB,amount: number) => a.map((channel,index) => channel * (1 - amount) + b[index] * amount) as RGB;
const distance = (a: RGB,b: RGB) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

function linear(value: number) {
  const channel=value/255;
  return channel<=.04045 ? channel/12.92 : ((channel+.055)/1.055)**2.4;
}

function oklab(rgb: RGB): RGB {
  const [r,g,b]=rgb.map(linear);
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [
    .2104542553*l+.793617785*m-.0040720468*s,
    1.9779984951*l-2.428592205*m+.4505937099*s,
    .0259040371*l+.7827717662*m-.808675766*s,
  ];
}

const chroma = (lab: RGB) => Math.hypot(lab[1],lab[2]);

export function dominantJukeboxColors(pixels: Uint8Array) {
  const buckets = new Map<number, {count:number;sum:RGB;sample:RGB}>();
  for (let i=0;i+2<pixels.length;i+=3) {
    const rgb: RGB=[pixels[i],pixels[i+1],pixels[i+2]];
    const key=((rgb[0]>>4)<<8)|((rgb[1]>>4)<<4)|(rgb[2]>>4);
    const bucket=buckets.get(key) ?? {count:0,sum:[0,0,0],sample:rgb};
    bucket.count++;
    rgb.forEach((value,index)=>{ bucket.sum[index]+=value; });
    buckets.set(key,bucket);
  }

  type ColorGroup = { count:number; center:RGB; swatches:{sample:RGB;lab:RGB}[] };
  const groups: ColorGroup[]=[];
  for (const {count,sum,sample} of [...buckets.values()].sort((a,b)=>b.count-a.count)) {
    const lab=oklab(sum.map(channel=>channel/count) as RGB);
    const group=groups.find(item=>distance(item.center,lab)<.063);
    if (group) {
      group.center=mix(group.center,lab,count/(group.count+count));
      group.count+=count;
      group.swatches.push({sample,lab});
    } else {
      groups.push({count,center:lab,swatches:[{sample,lab}]});
    }
  }

  if (!groups.length) return [];
  const [dominant,...others]=groups.sort((a,b)=>b.count-a.count);
  const floor=Math.max(2,Math.ceil(pixels.length/500));
  const significant=others.filter(group=>group.count>=floor);
  const selected=[dominant];
  while (selected.length<8 && significant.length) {
    // The background stays faithful to the largest group. Later swatches reward both coverage and perceptual distance.
    const options=significant.map(group=>{
      const novelty=Math.min(...selected.map(swatch=>distance(group.center,swatch.center)));
      return {group,novelty,score:Math.log1p(group.count/(floor*3))*.22+novelty*2+chroma(group.center)*3.2};
    }).filter(option=>option.novelty>=.054);
    const next=options.sort((a,b)=>b.score-a.score)[0]?.group;
    if (!next) break;
    selected.push(next);
    significant.splice(significant.indexOf(next),1);
  }

  return selected.map(group=>hex(group.swatches.reduce((best,swatch)=>
    distance(best.lab,group.center)<=distance(swatch.lab,group.center) ? best : swatch).sample));
}

function luminance([r,g,b]: RGB) {
  return .2126*linear(r)+.7152*linear(g)+.0722*linear(b);
}

export function jukeboxContrast(a: string,b: string) {
  return contrast(parse(a),parse(b));
}

function contrast(a: RGB,b: RGB) {
  const x=luminance(a), y=luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}

function parse(color: string) {
  return [1,3,5].map(index=>parseInt(color.slice(index,index+2),16)) as RGB;
}

function legible(color: RGB, toward: RGB, against: RGB[], minimum: number) {
  for (let step=0;step<40;step++) {
    const candidate=mix(color,toward,step/40).map(Math.round) as RGB;
    if (against.every(background=>contrast(candidate,background)>=minimum)) return candidate;
  }
  return toward;
}

export function jukeboxTheme(palette: string[] | undefined) {
  const colors=palette?.filter(value=>typeof value==="string"&&/^#[a-f0-9]{6}$/i.test(value)).map(parse) ?? [];
  if (!colors.length) return null;

  const swatches=colors.map(rgb=>({ rgb,lab:oklab(rgb),light:luminance(rgb) }));
  const main=swatches[0];
  const vivid=[...swatches].sort((a,b)=>chroma(b.lab)-chroma(a.lab));
  const accentSource=vivid[0].rgb;
  const isNeutral=chroma(vivid[0].lab)<.025;
  const other=vivid.find(swatch=>distance(swatch.lab,vivid[0].lab)>.12 && chroma(swatch.lab)>.028);
  const balance=swatches.slice(1).find(swatch=>distance(swatch.lab,main.lab)>.15) ?? swatches[1] ?? main;
  const highlight=swatches.reduce((lightest,swatch)=>lightest.light>=swatch.light ? lightest : swatch);
  const warm=main.rgb[0]>main.rgb[2]+65 && main.rgb[0]>=main.rgb[1];
  const brightField=!isNeutral && main.light>.014 && highlight.light>.56 && swatches.filter(swatch=>swatch.light>.30).length>=3;
  const dark=main.light<.33 && !brightField && !(warm && main.light>.14 && highlight.light>.62);
  const neutral: RGB=isNeutral ? dark?[21,21,21]:[250,250,250] : dark?[15,15,20]:[250,246,236];
  const text: RGB=isNeutral ? dark?[250,250,250]:[22,22,22] : dark?[255,249,245]:[24,20,25];
  const shade=(color:RGB,ratio:number)=>legible(color,neutral,[text],ratio);
  const canvas=brightField && main.light<.33 ? mix(main.rgb,highlight.rgb,.62) : main.rgb;
  const base=shade(mix(canvas,neutral,.12),7.4);
  const glow=shade(mix(accentSource,base,dark?.18:.22),4.9);
  const edge=shade(mix((other ?? balance).rgb,base,.30),5.2);
  const halo=shade(mix(balance.rgb,base,.42),5.4);
  const flare=shade(mix(highlight.rgb,(other ?? balance).rgb,dark?.62:.20),5.2);
  const surface=shade(mix(mix(base,edge,.24),neutral,dark?.43:.49),7.8);
  const reader=shade(mix(glow,neutral,dark?.49:.48),7.8);
  const shell=shade(mix(mix(edge,base,.35),neutral,dark?.49:.62),7.8);
  const backgrounds=[base,glow,edge,halo,flare,surface,reader,shell];
  const accent=legible(accentSource,text,backgrounds,4.6);
  const alternateSource=other?.rgb ?? balance.rgb;
  const alternate=legible(alternateSource,text,[base,surface,reader,shell],4.7);
  const title=legible(accentSource,text,[reader,surface],4.8);
  const artistCandidate=other?.rgb ?? mix(alternateSource,text,.16);
  const artistTone=legible(artistCandidate,text,[reader,surface],4.8);
  const artist=distance(oklab(title),oklab(artistTone))>.05
    ? artistTone : legible(mix(text,reader,.27),text,[reader,surface],4.8);
  const muted=legible(mix(text,surface,.18),text,backgrounds,4.6);
  const border=legible(mix(alternate,surface,.42),text,backgrounds,3.15);
  const [black,white]: [RGB,RGB]=[[0,0,0],[255,255,255]];

  const tone = isNeutral ? "mono" : warm ? "warm" : dark ? "night" : "cool";
  return {
    dark, tone, base:hex(base), glow:hex(glow), edge:hex(edge), halo:hex(halo), flare:hex(flare),
    surface:hex(surface), reader:hex(reader), shell:hex(shell), text:hex(text), muted:hex(muted),
    border:hex(border), accent:hex(accent), alternate:hex(alternate), title:hex(title), artist:hex(artist),
    shadow:hex(mix(edge,neutral,dark?.40:.53)), focus:hex(legible(alternateSource,text,backgrounds,3.5)),
    signature:hex(legible(alternateSource,text,backgrounds,4.6)),
    onAccent:hex(contrast(black,accent)>contrast(white,accent)?black:white), label:hex(isNeutral ? main.rgb : accentSource),
  };
}
