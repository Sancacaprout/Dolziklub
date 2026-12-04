import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { WrappedWorkspace } from "@/components/wrapped-workspace";
import { clubMemberAccess } from "@/lib/club-email/server";
import { validWrappedEdition, wrappedCalendar, wrappedEnabled, wrappedFirstEdition } from "@/lib/wrapped-calendar";
import { validWrappedMember } from "@/lib/wrapped-server";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"DOL WRAPPED",robots:{index:false,follow:false}};

export default async function WrappedPage({params,searchParams}:{
  params:Promise<{edition:string}>;searchParams:Promise<{membre?:string}>;
}) {
  if (!wrappedEnabled()) notFound();
  const [{edition},{membre}]=await Promise.all([params,searchParams]);
  const year=Number(edition);
  if (!/^\d{4}$/.test(edition)||!validWrappedEdition(year)||(membre&&!validWrappedMember(membre))) notFound();
  const access=await clubMemberAccess();
  if (!access) redirect("/connexion");
  const calendar=wrappedCalendar(year);
  return <main className="page"><h1>DOL WRAPPED {edition}</h1>
    {calendar.phase==="locked"||calendar.phase==="countdown"
      ? <p>Cette édition ouvre le 15 décembre à minuit, heure de Paris.</p>
      : <WrappedWorkspace edition={year} owner={membre??access.member} member={access.member} roster={[]} opens={calendar.opens}/>}
    {year>wrappedFirstEdition&&<p><Link className="text-link" href={`/wrapped/${year-1}${membre?`?membre=${membre}`:""}`}>Édition {year-1}</Link></p>}
  </main>;
}
