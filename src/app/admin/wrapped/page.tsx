import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getAdminAccess } from "@/lib/admin-access";
import { wrappedCalendar, wrappedParisDay } from "@/lib/wrapped-calendar";
import { wrappedRoster } from "@/lib/wrapped-server";
import { WrappedWorkspace } from "@/components/wrapped-workspace";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Aperçu DOL WRAPPED",robots:{index:false,follow:false}};

export default async function AdminWrapped() {
  const access=await getAdminAccess();
  if (access.status==="signed-out") redirect("/connexion");
  if (access.status!=="admin") notFound();
  const edition=Number(wrappedParisDay(new Date()).slice(0,4));
  const roster=await wrappedRoster().catch(()=>[{id:access.actorId,name:"Administrateur"}]);
  return <main className="page dw-page"><h1 className="dw-sr-only">DOL WRAPPED · mode test</h1>
    <WrappedWorkspace preview edition={edition} owner={access.actorId} member={access.actorId} roster={roster} opens={wrappedCalendar(edition).opens}/>
  </main>;
}
