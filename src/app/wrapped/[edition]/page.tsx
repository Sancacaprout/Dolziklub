import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { WrappedWorkspace, type WrappedPayload } from "@/components/wrapped-workspace";
import { clubMemberAccess } from "@/lib/club-email/server";
import { validWrappedEdition, wrappedCalendar, wrappedEnabled, wrappedFirstEdition } from "@/lib/wrapped-calendar";
import { ensureWrapped, readWrapped, validWrappedMember, wrappedTheme } from "@/lib/wrapped-server";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"DOL WRAPPED",robots:{index:false,follow:false}};

export default async function WrappedPage({params,searchParams}:{
  params:Promise<{edition:string}>;searchParams:Promise<{membre?:string;vue?:string}>;
}) {
  if (!wrappedEnabled()) notFound();
  const [{edition},{membre,vue}]=await Promise.all([params,searchParams]);
  const year=Number(edition);
  if (!/^\d{4}$/.test(edition)||!validWrappedEdition(year)||(membre&&!validWrappedMember(membre))) notFound();
  const access=await clubMemberAccess();
  if (!access) redirect("/connexion");
  const calendar=wrappedCalendar(year);
  const locked=calendar.phase==="locked"||calendar.phase==="countdown";
  const kind=vue==="ceremonie"?"collective":"personal";
  const owner=membre??access.member;
  let initial:WrappedPayload|undefined;
  if (!locked) {
    try {
      await ensureWrapped(year);
      const snapshot=await readWrapped(year,access.member,owner,kind);
      initial=snapshot?.data?{state:"ready",snapshot:{...snapshot,data:snapshot.data},theme:await wrappedTheme(snapshot.data)}
        :{state:"empty"};
    } catch { initial={state:"error"}; }
    if (kind==="personal"&&owner!==access.member&&initial.state==="empty") notFound();
  }
  return <main className="page dw-page">
    <h1 className={locked?"dw-locked-title":"dw-sr-only"}>DOL WRAPPED {edition}</h1>
    {locked
      ? <section className="dw-locked"><p className="dw-eyebrow">Édition {edition}</p><p>Ouverture le 15 décembre à minuit, heure de Paris.</p>
          <Link className="dw-button dw-button--quiet" href="/">Retour à l’accueil</Link></section>
      : <WrappedWorkspace edition={year} owner={owner} member={access.member} roster={[]} opens={calendar.opens}
          initial={initial} initialKind={kind}/>}
    {year>wrappedFirstEdition&&<p className="dw-archives"><Link className="text-link" href={`/wrapped/${year-1}${membre?`?membre=${membre}`:""}`}>Édition {year-1}</Link></p>}
  </main>;
}
