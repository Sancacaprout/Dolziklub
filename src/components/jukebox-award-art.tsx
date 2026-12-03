import Image from "next/image";
import { useState, type ReactNode } from "react";
import type { Award } from "@/lib/jukebox";

const awardImages: Record<Award, string> = {
  weekly:"meilleure-moyenne",
  favorite:"favori-du-club",
  divided:"la-zizanie",
  agreed:"tous-d-accord",
  perfect:"le-sans-faute",
};

const symbols: Record<Award, ReactNode> = {
  weekly:<>
    <circle cx="80" cy="50" r="32" fill="var(--jb-art-color)" />
    <circle cx="80" cy="50" r="24" /><circle cx="80" cy="50" r="15" /><circle cx="80" cy="50" r="4" fill="var(--jb-art-ink)" />
    <path d="M66 81v9h28v-9M55 90h50v11H55z" fill="var(--jb-art-paper)" />
    <path d="m120 31 4-7m0 15 8-2m-87 21-8 2m10 5-5 5" />
  </>,
  favorite:<>
    <circle cx="80" cy="61" r="38" fill="var(--jb-art-color)" />
    <circle cx="80" cy="61" r="30" /><circle cx="80" cy="61" r="22" />
    <path d="M80 79 63 63c-13-15 5-26 17-11 12-15 30-4 17 11Z" fill="var(--jb-art-paper)" />
    <path d="m124 40 7-5m-8 54 7 6M28 52l9 1m-4 30 7-4" />
  </>,
  divided:<>
    <path d="M73 22A39 39 0 0 0 69 98l8-24-9-11 9-16Z" fill="var(--jb-art-color)" />
    <path d="M87 23a39 39 0 0 1-3 76l9-27-10-11 9-17Z" fill="var(--jb-art-paper)" />
    <path d="M64 34a29 29 0 0 0-5 51m-1-40a20 20 0 0 0-2 29m44-33a27 27 0 0 1-5 43m7-27a16 16 0 0 1-3 17m25-33 10-9m-8 19 10-1m-99 31-9 10m8-20-10 2" />
  </>,
  agreed:<>
    <circle cx="80" cy="61" r="38" fill="var(--jb-art-color)" />
    <circle cx="80" cy="61" r="28" fill="var(--jb-art-paper)" />
    <path d="M23 60h22l7-10 10 20 8-25 10 33 10-33 8 25 10-20 7 10h22M62 29l4-9m29 9-3-9m-31 70-4 8m40-8 5 8" />
  </>,
  perfect:<>
    <circle cx="75" cy="61" r="39" fill="var(--jb-art-color)" />
    <circle cx="75" cy="61" r="31" /><circle cx="75" cy="61" r="23" />
    <circle cx="75" cy="61" r="10" fill="var(--jb-art-paper)" /><circle cx="75" cy="61" r="3" fill="var(--jb-art-ink)" />
    <path d="m110 20 5 14 14 5-14 5-5 14-5-14-14-5 14-5Zm14 55 3 6 6 3-6 2-3 7-3-7-7-2 7-3Z" fill="var(--jb-art-paper)" />
    <path d="m34 31-7-5m4 63-7 5" />
  </>,
};

export function JukeboxAwardArt({ award }: { award: Award }) {
  const [unavailable, setUnavailable] = useState<Award | null>(null);
  if (unavailable !== award) {
    return <Image className="jb-award-art" src={`/jukebox/awards/${awardImages[award]}.webp`}
      alt="" aria-hidden="true" width={320} height={240} unoptimized onError={()=>setUnavailable(award)} />;
  }
  return <svg className="jb-award-art" viewBox="0 0 160 120" aria-hidden="true" focusable="false"
    fill="none" stroke="var(--jb-art-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 105h124M21 15h118" opacity=".18" strokeDasharray="2 4" />
    {symbols[award]}
  </svg>;
}
