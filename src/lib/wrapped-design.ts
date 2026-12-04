import type { CSSProperties } from "react";
import { dominantJukeboxColors, jukeboxContrast, jukeboxTheme } from "./jukebox-appearance";
import { defaultProfileTheme, profileThemes, type ProfileThemeId } from "./profile-themes";

export type WrappedTheme = ProfileThemeId|"monochrome";
export type WrappedExcerpt = { id:number|null; title:string; artist:string; source:string|null; href:string|null };
export const wrappedMotion={intro:5_800,introPrepare:2_100,ceremonyIntro:4_600,award:8_200,
  podiumLead:1_300,podiumStep:1_050,chapter:640,progressDelay:480} as const;

const forms=["editorial","sleeve","signal"] as const;
const ornaments=["none","groove","rule"] as const;
export function wrappedStyle(profile:WrappedTheme, palette:string[], seed:string, chapter="intro") {
  const preferred=profileThemes.find(item=>item.id===profile)??profileThemes.find(item=>item.id===defaultProfileTheme)!;
  // A monochrome cover keeps its own grayscale range. Fonts and compositions can still follow the profile.
  const source=profile==="monochrome"?["#ececec","#242424","#747474","#aeaeae","#393939"]:
    palette.length?palette:[...preferred.previewColors];
  const colors=jukeboxTheme(source)!;
  let hash=0;
  for (const letter of seed+"|"+chapter) hash=(Math.imul(hash,31)+letter.charCodeAt(0))>>>0;
  const form=forms[hash%forms.length], ornament=ornaments[(hash>>>3)%ornaments.length];
  const alternate=chapter==="relations"||chapter==="critique"||chapter==="chronologie";
  const accent=alternate?colors.alternate:colors.accent;
  const onAccent=alternate?(jukeboxContrast("#000000",accent)>jukeboxContrast("#ffffff",accent)?"#000000":"#ffffff"):colors.onAccent;
  const serif=["cinema-screen","archive-file","cassette-deck","museum-label"].includes(preferred.previewMotif??"");
  const variables:CSSProperties={
    "--dw-ground":colors.base,"--dw-paper":colors.surface,"--dw-audio":colors.reader,
    "--dw-ink":colors.text,"--dw-muted":colors.muted,"--dw-edge":colors.border,"--dw-deep":colors.edge,
    "--dw-light":colors.glow,"--dw-halo":colors.halo,"--dw-accent":accent,"--dw-alt":colors.alternate,
    "--dw-on-accent":onAccent,"--dw-shadow":colors.shadow,"--dw-focus":colors.focus,
    "--dw-title-font":serif?"Georgia, serif":"var(--font-display, system-ui), sans-serif",
    "--dw-title-weight":serif?"500":"750","--dw-title-track":serif?"-.075em":"-.089em",
    "--dw-intro-ms":`${wrappedMotion.intro}ms`,"--dw-scene-ms":`${wrappedMotion.chapter}ms`,
    "--dw-origin":form==="signal"?"84% 12%":form==="sleeve"?"15% 39%":"72% 5%",
    "--dw-stroke":form==="signal"?"1px":"2px","--dw-relief":form==="editorial"?"6px 6px":"0px 8px",
    "--dw-reveal-x":form==="signal"?"1.25rem":"0px","--dw-reveal-y":form==="signal"?".3rem":".9rem",
  } as CSSProperties;
  return {variables,form,ornament,dark:colors.dark,palette:source,colors};
}

export function wrappedImage(url:string) {
  return new Promise<HTMLImageElement>((resolve,reject)=>{
    const target=new URL(url,window.location.href);
    if ((target.origin!==window.location.origin&&target.protocol!=="https:")||target.username||target.password) {
      reject(new Error("image_unavailable"));return;
    }
    const image=new Image();
    if (target.origin!==window.location.origin) image.crossOrigin="anonymous";
    image.src=target.href;
    void image.decode().then(()=>resolve(image),reject);
  });
}

const palettes=new Map<string,Promise<string[]>>();
export function wrappedCoverPalette(url:string) {
  const known=palettes.get(url);
  if (known) return known;
  const palette=wrappedImage(url).then(image=>{
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=48;
    const context=canvas.getContext("2d",{willReadFrequently:true});
    if (!context) return [];
    context.drawImage(image,0,0,48,48);
    const rgba=context.getImageData(0,0,48,48).data;
    const rgb:number[]=[];
    for (let index=0;index<rgba.length;index+=4) if (rgba[index+3]>=210) rgb.push(rgba[index],rgba[index+1],rgba[index+2]);
    return dominantJukeboxColors(new Uint8Array(rgb));
  }).catch(()=>[]);
  if (palettes.size>=24) {
    const oldest=palettes.keys().next().value;
    if (oldest) palettes.delete(oldest);
  }
  palettes.set(url,palette);
  return palette;
}

export const wrappedDate=(value:string)=>new Intl.DateTimeFormat("fr-FR",{
  dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Paris"
}).format(new Date(value));
export const wrappedNumber=(value:number|null|undefined,digits=2)=>value==null?"Indisponible":value.toLocaleString("fr-FR",{maximumFractionDigits:digits});
