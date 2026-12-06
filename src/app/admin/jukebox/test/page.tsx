import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Jukebox } from "@/components/jukebox";
import { getAdminAccess } from "@/lib/admin-access";
import { jukeboxTestModeEnabled } from "@/lib/jukebox-test-mode";
import "../../../jukebox/jukebox.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mode test du Jukebox | DOL ZIKLUB", robots: { index: false, follow: false } };

export default async function JukeboxTestPage({ searchParams }: { searchParams: Promise<{ depuis?: string }> }) {
  if (!jukeboxTestModeEnabled) notFound();
  const access = await getAdminAccess();
  if (access.status === "signed-out") redirect("/connexion");
  if (access.status !== "admin") notFound();

  const { depuis } = await searchParams;
  return <Jukebox key="test" avatarBase="" testExit={depuis === "jukebox" ? "/jukebox" : "/admin/jukebox"} />;
}
