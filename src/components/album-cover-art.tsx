"use client";

import Image from "next/image";
import { useState } from "react";

export function AlbumCoverArt({ cover, title }: { cover: string | null; title: string }) {
  const [broken,setBroken]=useState(false);
  const missing=!cover || broken;
  return <div className="album-sheet__cover" data-cover-missing={missing || undefined}>
    {cover && !broken
      ? <Image src={cover} alt={`Pochette de ${title}`} fill preload sizes="(max-width: 700px) 90vw, 40vw"
          onError={() => setBroken(true)}/>
      : <span className="album-cover-placeholder">Pochette indisponible</span>}
  </div>;
}
