import Link from "next/link";
import { PersonalAlbumReserve } from "@/components/personal-album-reserve";
import "./reserve.css";

export const metadata = { title: "Ma réserve — DOL ZIKLUB", robots: { index: false, follow: false } };

export default function ReservePage() {
  return <main className="page reserve-page">
    <Link href="/albums" className="reserve-back">← Albums</Link>
    <h1>Ma <em>réserve.</em></h1>
    <p className="page-lede">Garde tes idées d’écoute dans un espace privé.</p>
    <PersonalAlbumReserve />
  </main>;
}
