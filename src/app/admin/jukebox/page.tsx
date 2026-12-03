import { notFound, redirect } from "next/navigation";
import { getAdminAccess } from "@/lib/admin-access";
import { jukeboxAvatarBase } from "@/lib/jukebox-server";
import { Jukebox } from "@/components/jukebox";
import "../../jukebox/jukebox.css";

export const dynamic = "force-dynamic";

export default async function AdminJukeboxPage() {
  const access = await getAdminAccess();
  if (access.status === "signed-out") redirect("/connexion");
  if (access.status !== "admin") notFound();
  return <Jukebox avatarBase={jukeboxAvatarBase()} admin />;
}
