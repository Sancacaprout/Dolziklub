import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { clubMemberAccess } from "@/lib/club-email/server";
import { jukeboxAvatarBase } from "@/lib/jukebox-server";
import { Jukebox } from "@/components/jukebox";
import "./jukebox.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title:"Le Jukebox — DOL ZIKLUB",robots:{index:false,follow:false} };

export default async function JukeboxPage({ searchParams }: { searchParams: Promise<{ morceau?: string }> }) {
  const member = await clubMemberAccess().catch(() => null);
  if (!member) redirect("/connexion");
  const { data: profile } = await member.client.from("member_profiles").select("role").eq("id", member.member).maybeSingle();
  return <Jukebox memberId={member.member} avatarBase={jukeboxAvatarBase()} initialTrack={(await searchParams).morceau} canTest={profile?.role === "admin"} />;
}
