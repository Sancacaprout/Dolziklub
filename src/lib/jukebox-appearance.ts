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

export function dominantJukeboxColors(pixels: Uint8Array) {
  const buckets = new Map<number, {count:number;sum:RGB}>();
  for (let i=0;i+2<pixels.length;i+=3) {
    const rgb: RGB=[pixels[i],pixels[i+1],pixels[i+2]];
    const key=((rgb[0]>>5)<<6)|((rgb[1]>>5)<<3)|(rgb[2]>>5);
    const bucket=buckets.get(key) ?? {count:0,sum:[0,0,0]};
    bucket.count++;
    rgb.forEach((value,index)=>{ bucket.sum[index]+=value; });
    buckets.set(key,bucket);
  }
  const groups: {count:number;color:RGB}[]=[];
  for (const {count,sum} of [...buckets.values()].sort((a,b)=>b.count-a.count)) {
    const shade=sum.map(channel=>channel/count) as RGB;
    const match=groups.find(group=>distance(group.color,shade)<44);
    if (match) {
      match.color=mix(match.color,shade,count/(match.count+count));
      match.count+=count;
    } else {
      groups.push({count,color:shade});
    }
  }
  return groups.sort((a,b)=>b.count-a.count)
    .filter((group,index)=>index===0 || group.count>=pixels.length/300)
    .slice(0,5).map(group=>hex(group.color));
}

function luminance(rgb: RGB) {
  const linear = rgb.map(value => {
    const channel=value/255;
    return channel<=.04045 ? channel/12.92 : ((channel+.055)/1.055)**2.4;
  });
  return .2126*linear[0]+.7152*linear[1]+.0722*linear[2];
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
  for (let step=0;step<20;step++) {
    const candidate=mix(color,toward,step/20).map(Math.round) as RGB;
    if (against.every(background=>contrast(candidate,background)>=minimum)) return candidate;
  }
  return toward;
}

export function jukeboxTheme(palette: string[] | undefined) {
  const colors=palette?.filter(value=>typeof value==="string"&&/^#[a-f0-9]{6}$/i.test(value)).map(parse) ?? [];
  if (!colors.length) return null;

  const [dominant,secondary=dominant,third=secondary]=colors;
  const dark=luminance(dominant)<.30;
  const paper: RGB=dark?[18,16,20]:[250,248,241];
  const text: RGB=dark?[255,249,241]:[23,21,24];
  const base=legible(dominant,paper,[text],7);
  const glow=legible(mix(secondary,dominant,.20),paper,[text],7);
  const edge=legible(mix(third,dominant,.55),paper,[text],7);
  const surface=mix(base,paper,dark?.44:.64);
  const panelColors=[base,glow,edge,surface,paper];
  const accentSource=colors.slice(1).find(color=>distance(color,base)>72) ?? dominant;
  const accent=legible(accentSource,text,panelColors,4.6);
  const muted=legible(mix(text,surface,.22),text,panelColors,4.6);
  const border=legible(mix(text,surface,.42),text,panelColors,3.1);
  const [black,white]: [RGB,RGB]=[[0,0,0],[255,255,255]];

  return {
    dark, base:hex(base), glow:hex(glow), edge:hex(edge), surface:hex(surface), text:hex(text),
    muted:hex(muted), border:hex(border), accent:hex(accent),
    onAccent:hex(contrast(black,accent)>contrast(white,accent)?black:white), label:hex(accentSource),
  };
}
