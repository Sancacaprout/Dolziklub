"use client";

import type { AuthChangeEvent } from "@supabase/supabase-js";
import Link from "@/components/club-link";
import Image from "next/image";
import { assistanceBase } from "@/lib/assistance-routing";
import type { AssistanceIdentity } from "@/lib/assistance-context";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { createDeferredAuthSync } from "@/lib/supabase/deferred-auth-sync";

const links = [
  ["Accueil", "/"], ["Tableur", "/tableur"], ["Albums", "/albums"], ["Le Jukebox", "/jukebox"], ["Membres", "/membres"],
  ["Classements", "/classements"], ["Mèmes", "/memes"], ["Le Tribunal", "/tribunal"],
  ["Mises à jour", "/mises-a-jour"], ["Idées", "/idees"],
] as const;

export function SiteHeader({ member }: { member?: AssistanceIdentity } = {}) {
  const currentPath = usePathname();
  const pathname = member ? currentPath.slice(assistanceBase.length) || "/" : currentPath;
  const [open, setOpen] = useState(false);
  const [accountLabel, setAccountLabel] = useState("Connexion");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (member || !isSupabaseConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    let request: AbortController | null = null;
    let verifiedActor: string | null = null;
    const sync = async () => {
      request?.abort();
      const next = new AbortController();
      request = next;
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (next.signal.aborted) return;
        const username = user?.app_metadata?.username;
        setAccountLabel(user ? (typeof username === "string" && username ? `@${username}` : "Mon compte") : "Connexion");
        if (user?.id !== verifiedActor) setIsAdmin(false);
        verifiedActor = user?.id ?? null;
        if (!user) return;
        const response = await fetch("/api/admin/access", { cache: "no-store", signal: next.signal });
        const result = response.ok ? await response.json() : null;
        if (!next.signal.aborted) setIsAdmin(result?.admin === true);
      } catch {
        if (!next.signal.aborted) setIsAdmin(false);
      }
    };
    const deferredSync = createDeferredAuthSync(sync);
    const { data: listener } = supabase.auth.onAuthStateChange((event: AuthChangeEvent) => {
      if (event === "SIGNED_OUT") {
        request?.abort();
        verifiedActor = null;
        setIsAdmin(false);
        setAccountLabel("Connexion");
      }
      deferredSync.schedule();
    });
    deferredSync.schedule();
    const onFocus = () => deferredSync.schedule();
    window.addEventListener("focus", onFocus);
    return () => {
      request?.abort();
      deferredSync.cancel();
      listener.subscription.unsubscribe();
      window.removeEventListener("focus", onFocus);
    };
  }, [member]);

  const accountHref = member || accountLabel !== "Connexion" ? "/compte" : "/connexion";

  const currentPage = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)) ? "page" : undefined;
  const closeMenu = () => setOpen(false);

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link href="/" className="logo" onClick={closeMenu}>DOL <i>ZIKLUB</i></Link>
        <button type="button" className="menu-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="main-nav">Menu</button>
        <nav id="main-nav" className={open ? "open" : ""} aria-label="Navigation principale">
          {links.filter(([,href])=>href!=="/jukebox"||accountHref==="/compte").map(([label, href]) => <Link key={href} href={href} aria-current={currentPage(href)} onClick={closeMenu}>{label}</Link>)}
          {!member && isAdmin && <Link className="admin-nav-link" href="/admin" prefetch={false} aria-current={currentPage("/admin")} onClick={closeMenu}>ADMIN</Link>}
          <Link href={accountHref} aria-current={currentPage(member ? "/profil" : accountHref)} onClick={closeMenu}>
            {member ? <>{member.avatarUrl && <Image unoptimized src={member.avatarUrl} alt="" width={24} height={24} className="assistance-avatar" />}Mon profil · @{member.username}</> : accountLabel}
          </Link>
          <Link className="random-link" href="/hasard" aria-current={currentPage("/hasard")} onClick={closeMenu}>Album au hasard ↗</Link>
        </nav>
      </div>
    </header>
  );
}
