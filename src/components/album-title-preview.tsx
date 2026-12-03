"use client";

import Image from "next/image";
import { AlbumContextLink } from "@/components/album-context-link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type PreviewPosition = { left: number; top: number } | null;

function previewPosition(element: HTMLElement): PreviewPosition {
  const rect=element.getBoundingClientRect();
  const width=Math.min(280,window.innerWidth-24);
  const height=Math.min(372,window.innerHeight-24);
  const left=Math.max(12,Math.min(rect.left,window.innerWidth-width-12));
  const below=rect.bottom+12;
  return {left,top:below+height<=window.innerHeight-12 ? Math.max(12,below) : Math.max(12,rect.top-height-12)};
}

export function AlbumTitlePreview({
  href,
  title,
  artist,
  cover,
  label,
  thumbnail,
  returnAnchor,
}: {
  href: string;
  title: string;
  artist: string | null;
  cover: string | null;
  label: string;
  thumbnail?: boolean;
  returnAnchor?: string;
}) {
  const [position,setPosition]=useState<PreviewPosition>(null);
  const anchor=useRef<HTMLAnchorElement>(null);
  const open=position!==null;

  useEffect(()=>{
    if (!open) return;
    const move=()=>{
      const element=anchor.current;
      if (!element) return;
      const rect=element.getBoundingClientRect();
      if (rect.bottom<0 || rect.top>innerHeight || rect.right<0 || rect.left>innerWidth) setPosition(null);
      else setPosition(previewPosition(element));
    };
    window.addEventListener("scroll",move,true);
    window.addEventListener("resize",move);
    return ()=>{
      window.removeEventListener("scroll",move,true);
      window.removeEventListener("resize",move);
    };
  },[open]);

  return (
    <AlbumContextLink
      className="sheet-album-title-link sheet-album-title-link--preview"
      href={href}
      returnAnchor={returnAnchor}
      ref={anchor}
      onClick={event => event.stopPropagation()}
      onMouseEnter={event=>setPosition(previewPosition(event.currentTarget))}
      onMouseLeave={() => setPosition(null)}
      onFocus={event=>setPosition(previewPosition(event.currentTarget))}
      onBlur={() => setPosition(null)}
      onKeyDown={event=>{ if (event.key==="Escape") setPosition(null); }}
    >
      {thumbnail && cover && <Image unoptimized className="sheet-album-title-thumb" src={cover} alt="" width={44} height={44} loading="lazy" />}
      <b>{title}</b>
      {position && createPortal(
        <span
          aria-hidden="true"
          className="album-title-preview"
          style={{ left: position.left, top: position.top }}
        >
          <span className="album-title-preview__cover">
            {cover ? <Image unoptimized src={cover} alt="" width={280} height={280} /> : <span>DOL<br />ZIKLUB</span>}
          </span>
          <span className="album-title-preview__copy">
            <small>{label}</small>
            <strong>{title}</strong>
            {artist && <em>{artist}</em>}
          </span>
        </span>, document.body
      )}
    </AlbumContextLink>
  );
}
