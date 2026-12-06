"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { inAssistance } from "@/lib/assistance-routing";
import { DolCursorProvider } from "@/components/dol-cursor";
import { RatingAccessibilityProvider } from "@/components/rating-accessibility";
import { MusicPlayerProvider } from "@/components/music-player";
import { SiteHeader } from "@/components/site-header";
import { Footer } from "@/components/footer";
import { NotificationBell } from "@/components/notification-bell";

export function SiteShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const assistance = inAssistance(pathname);
  // The Jukebox selects its own public or member navigation on the server.
  const clubChrome = !assistance && pathname !== "/jukebox";
  return <DolCursorProvider disabled={assistance} pathname={pathname}><RatingAccessibilityProvider disabled={assistance}><MusicPlayerProvider readOnly={assistance}>{clubChrome && <SiteHeader />}{children}
    {clubChrome && <><Footer /><NotificationBell /></>}
  </MusicPlayerProvider></RatingAccessibilityProvider></DolCursorProvider>;
}
