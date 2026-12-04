"use client";

import { useEffect } from "react";
import { assistanceBase } from "@/lib/assistance-routing";

export function AssistanceSessionBanner({ username, expiresAt, session }: { username: string; expiresAt: string; session: string }) {
  useEffect(() => {
    const delay = Math.max(0, Date.parse(expiresAt) - Date.now());
    const timer = window.setTimeout(() => window.location.replace(assistanceBase), delay + 500);
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    const check = () => {
      if (document.visibilityState !== "visible") return;
      void fetch(assistanceBase + "/lecture?source=session", { cache: "no-store" }).then(async response => {
        if (response.status === 401 || response.ok && (await response.json()).session !== session) {
          window.location.replace(assistanceBase);
        }
      }).catch(() => undefined);
    };
    const interval = window.setInterval(check, 30_000);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", check);
    };
  }, [expiresAt, session]);

  return <aside className="assistance-session-banner" aria-label="Mode assistance">
    <strong>Assistance — @{username} — Lecture seule</strong>
    <form method="post" action="/admin/assistance"><button type="submit">Quitter</button></form>
  </aside>;
}
