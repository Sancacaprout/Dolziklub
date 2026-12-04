import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { Footer } from "@/components/footer";
import { NotificationBell } from "@/components/notification-bell";
import { AssistanceSessionBanner } from "@/components/assistance-session-banner";
import { getAssistanceContext, type AssistanceNotice } from "@/lib/assistance-context";
import "./session.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "same-origin" };

export default async function AssistanceLayout({ children }: { children: ReactNode }) {
  const context = await getAssistanceContext();
  if (!context) redirect("/admin?assistance=unavailable");
  const notices = await context.read("notifications");
  if (notices === null) redirect("/admin?assistance=unavailable");

  return <>
    <AssistanceSessionBanner username={context.target.username} expiresAt={context.target.expiresAt} session={context.target.session} />
    <SiteHeader member={context.target} />
    {children}
    <Footer readOnly />
    <NotificationBell key={context.target.session} readOnlyNotices={notices as AssistanceNotice[]} />
  </>;
}
