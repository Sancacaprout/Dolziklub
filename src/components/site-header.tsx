"use client";

import type { AuthChangeEvent } from "@supabase/supabase-js";
import Link from "@/components/club-link";
import Image from "next/image";
import { assistanceBase } from "@/lib/assistance-routing";
import type { AssistanceIdentity } from "@/lib/assistance-context";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AccountSignOut } from "@/components/auth/account-signout";
import { useSiteNavigationAnchor } from "@/components/site-navigation-anchor";
import { accountEntries, activeNavigationEntry, navigationGroups } from "@/lib/site-navigation";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { createDeferredAuthSync } from "@/lib/supabase/deferred-auth-sync";

export function SiteHeader({ member }: { member?: AssistanceIdentity } = {}) {
  const currentPath = usePathname();
  const pathname = member ? currentPath.slice(assistanceBase.length) || "/" : currentPath;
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

  return <HeaderNavigation key={currentPath} pathname={pathname} member={member} accountLabel={accountLabel} isAdmin={isAdmin} />;
}

function HeaderNavigation({ pathname, member, accountLabel, isAdmin }: {
  pathname: string; member?: AssistanceIdentity; accountLabel: string; isAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const header = useRef<HTMLElement>(null);
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const triggers = useRef<Record<string, HTMLButtonElement | null>>({});
  const hash = useSiteNavigationAnchor();
  const signedIn = accountLabel !== "Connexion";

  function closeMenus() {
    setOpen(false);
    setGroup(null);
  }

  useEffect(() => {
    if (!open && !group) return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !header.current?.contains(event.target)) closeMenus();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (group) {
        setGroup(null);
        triggers.current[group]?.focus();
      } else {
        closeMenus();
        mobileToggle.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEscape);
    window.addEventListener("hashchange", closeMenus);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEscape);
      window.removeEventListener("hashchange", closeMenus);
    };
  }, [open, group]);

  const destinations = navigationGroups.flatMap(({ id, label, entries }) => {
    const visible = entries.filter(entry => member ? entry.assistance : !entry.assistanceOnly && (signedIn || !entry.membersOnly));
    return visible.length ? [{ id, label, entries: visible }] : [];
  });
  const active = activeNavigationEntry([...destinations.flatMap(item => item.entries), ...accountEntries], pathname, hash);
  const current = (href: string): "page" | undefined => active === href ? "page" : undefined;

  const menu = ({ id, label, entries }: (typeof destinations)[number], signOut = false) => {
    const expanded = group === id;
    return <div key={id} className="site-nav__group">
      <button type="button" className="site-nav__trigger" ref={element => { triggers.current[id] = element; }}
        aria-expanded={expanded} aria-controls={"site-nav-" + id}
        data-active={entries.some(entry => entry.href === active) || undefined}
        onClick={() => setGroup(expanded ? null : id)}>
        <span>{label}</span><span className="site-nav__chevron" aria-hidden="true" />
      </button>
      <ul className="site-nav__panel" id={"site-nav-" + id} hidden={!expanded}>
        {entries.map(({ href, label, className }) => {
          const props = { className, "aria-current": current(href), onClick: closeMenus };
          return <li key={href}>{href.includes("#")
            ? <a href={href} {...props}>{label}</a>
            : <Link href={href} {...props}>{label}</Link>}</li>;
        })}
        {signOut && <li><AccountSignOut nav onSignedOut={closeMenus} /></li>}
      </ul>
    </div>;
  };

  return <header className="site-header" ref={header}>
    <div className="site-header__inner">
      <Link href="/" className="logo" onClick={closeMenus}>DOL <i>ZIKLUB</i></Link>
      <button type="button" className="menu-toggle" ref={mobileToggle}
        onClick={() => open ? closeMenus() : setOpen(true)} aria-expanded={open} aria-controls="main-nav">
        <span aria-hidden="true">{open ? "×" : "☰"}</span>{open ? "Fermer le menu" : "Menu"}
      </button>
      <nav id="main-nav" className={open ? "site-nav open" : "site-nav"} aria-label="Navigation principale">
        <Link href="/" aria-current={pathname === "/" ? "page" : undefined} onClick={closeMenus}>Accueil</Link>
        {destinations.map(item => item.id === "jukebox" && !signedIn
          ? <Link key={item.id} href="/jukebox" prefetch={false}
              aria-current={pathname === "/jukebox" ? "page" : undefined} onClick={closeMenus}>{item.label}</Link>
          : menu(item))}
        {!member && isAdmin && <Link className="admin-nav-link" href="/admin" prefetch={false}
          aria-current={pathname === "/admin" || pathname.startsWith("/admin/") ? "page" : undefined}
          onClick={closeMenus}>Admin</Link>}
        {member ? <Link href="/compte" aria-current={pathname === "/profil" ? "page" : undefined} onClick={closeMenus}>
          {member.avatarUrl && <Image unoptimized src={member.avatarUrl} alt="" width={24} height={24} className="assistance-avatar" />}
          Mon profil · @{member.username}
        </Link> : signedIn
          ? menu({ id: "compte", label: accountLabel, entries: accountEntries }, true)
          : <Link href="/connexion" aria-current={pathname === "/connexion" ? "page" : undefined} onClick={closeMenus}>{accountLabel}</Link>}
      </nav>
    </div>
  </header>;
}
