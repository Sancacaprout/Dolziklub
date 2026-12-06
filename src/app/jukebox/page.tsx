import type { Metadata } from "next";
import { clubMemberAccess } from "@/lib/club-email/server";
import { getPublicJukeboxData, jukeboxAvatarBase } from "@/lib/jukebox-server";
import { Jukebox, PublicJukebox } from "@/components/jukebox";
import { SiteHeader } from "@/components/site-header";
import { Footer } from "@/components/footer";
import { NotificationBell } from "@/components/notification-bell";
import "./jukebox.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title:"Le Jukebox — DOL ZIKLUB",robots:{index:false,follow:false} };

export default async function JukeboxPage({ searchParams }: { searchParams: Promise<{ morceau?: string }> }) {
  const member = await clubMemberAccess().catch(() => null);
  if (!member) {
    const initial = await getPublicJukeboxData().catch(() => null);
    return <PublicJukebox initial={initial} />;
  }
  const { data: profile } = await member.client.from("member_profiles").select("role").eq("id", member.member).maybeSingle();
  return <><SiteHeader /><Jukebox memberId={member.member} avatarBase={jukeboxAvatarBase()}
    initialTrack={(await searchParams).morceau} canTest={profile?.role === "admin"} /><Footer /><NotificationBell /></>;
}
