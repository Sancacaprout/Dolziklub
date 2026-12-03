"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type PreviewPosition = { left: number; top: number } | null;

export function AlbumTitlePreview({
  href,
  title,
  artist,
  cover,
  label,
  thumbnail,
}: {
  href: string;
  title: string;
  artist: string | null;
  cover: string | null;
  label: string;
  thumbnail?: boolean;
}) {
  const [position, setPosition] = useState<PreviewPosition>(null);

  const showPreview = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 24);
    const height = Math.min(372, window.innerHeight - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    const below = rect.bottom + 12;
    setPosition({
      left,
      top: below + height <= window.innerHeight - 12 ? below : Math.max(12, rect.top - height - 12),
    });
  };

  useEffect(() => {
    if (!position) return;
    const hide=()=>setPosition(null);
    window.addEventListener("scroll",hide,true);
    window.addEventListener("resize",hide);
    return ()=>{
      window.removeEventListener("scroll",hide,true);
      window.removeEventListener("resize",hide);
    };
  },[position]);

  return (
    <Link
      className="sheet-album-title-link sheet-album-title-link--preview"
      href={href}
      onMouseEnter={(event) => showPreview(event.currentTarget)}
      onMouseLeave={() => setPosition(null)}
      onFocus={(event) => showPreview(event.currentTarget)}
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
    </Link>
  );
}
