import type { CSSProperties } from "react";
import type { JukeboxVisualTheme } from "@/lib/jukebox-visual-theme";

export function AlbumAtmosphere({theme}: {theme: JukeboxVisualTheme}) {
  const palette=theme.colors;
  if (!palette) return null;
  const {base,edge,glow,halo,flare,surface,reader,shell,text,muted,accent,alternate,title,artist,border,shadow,focus,onAccent,signature}=palette;
  // Only numerically derived palette values are serialized, and the selector exists only on a live album sheet.
  const shellColors={base,surface,reader,shell,text,muted,accent,alternate,title,artist,border,shadow,focus,onAccent,signature};
  const declarations=Object.entries(shellColors).map(([role,hex])=>`--album-${role}:${hex}`).join(";");
  const bodySelector="body:has(> .album-page[data-album-tone]):not(:has(> .album-page [data-cover-missing]))";
  const layer={...theme.backdrop,"--jb-decor-base":base,"--jb-decor-edge":edge,"--jb-decor-glow":glow,
    "--jb-decor-halo":halo,"--jb-decor-flare":flare} as CSSProperties;
  return <>
    <style>{`${bodySelector}{${declarations}}`}</style>
    <div className="jb-atmosphere album-atmosphere" data-active="true" aria-hidden="true">
      <div className="jb-atmosphere__layer" data-visible="true" data-current="true" style={layer}/>
    </div>
  </>;
}
