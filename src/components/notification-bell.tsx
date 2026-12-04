"use client";

import Link from "@/components/club-link";
import type { AssistanceNotice } from "@/lib/assistance-context";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { createDeferredAuthSync } from "@/lib/supabase/deferred-auth-sync";
import { notificationHref, notificationPresentation } from "@/lib/internal-notifications";
import { iconPath } from "@/lib/club-email/catalog";

type Notification = AssistanceNotice;

function formatDate(date: string) {
  const difference = Date.now() - new Date(date).getTime();
  const minutes = Math.max(0, Math.floor(difference / 60_000));
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(date));
}

export function NotificationBell({ readOnlyNotices }: { readOnlyNotices?: Notification[] } = {}) {
  const readOnly = readOnlyNotices !== undefined;
  const configured = !readOnly && isSupabaseConfigured();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>(readOnlyNotices ?? []);
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!configured) return;
    const { data } = await getSupabaseBrowserClient()
      .from("member_notifications")
      .select("id, kind, title, body, href, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    setNotifications((data ?? []) as Notification[]);
  }, [configured]);

  useEffect(() => {
    if (!configured) return;
    const supabase = getSupabaseBrowserClient();
    const syncMember = async () => {
      const { data } = await supabase.auth.getUser();
      setMemberId(data.user?.id ?? null);
      if (data.user) await loadNotifications();
      else setNotifications([]);
    };
    void syncMember();
    const deferredSync = createDeferredAuthSync(syncMember);
    const { data: authListener } = supabase.auth.onAuthStateChange(deferredSync.schedule);
    const channel = supabase
      .channel("member-notifications")
      .on("postgres_changes", { event: "*", schema: "public", table: "member_notifications" }, () => {
        void loadNotifications().then(() => window.dispatchEvent(new Event("dol-badges-refresh")));
      })
      .subscribe();
    return () => {
      deferredSync.cancel();
      authListener.subscription.unsubscribe();
      void supabase.removeChannel(channel);
    };
  }, [configured, loadNotifications]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && panelRef.current?.contains(document.activeElement)) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const markRead = useCallback(async (id?:string) => {
    const unreadIds = notifications.filter((notification) => !notification.read_at && (!id || notification.id===id)).map((notification) => notification.id);
    if (!unreadIds.length || !configured) return;
    const readAt = new Date().toISOString();
    setNotifications((current) => current.map((notification) =>
      unreadIds.includes(notification.id) ? { ...notification, read_at: readAt } : notification,
    ));
    const { error } = await getSupabaseBrowserClient().from("member_notifications").update({ read_at: readAt }).in("id", unreadIds);
    if (error) await loadNotifications();
  }, [configured, loadNotifications, notifications]);

  const toggle = () => {
    setOpen(!open);
  };

  const remove = async (id: string) => {
    setNotifications((current) => current.filter((notification) => notification.id !== id));
    if (configured) await getSupabaseBrowserClient().from("member_notifications").delete().eq("id", id);
  };

  const clear = async () => {
    setNotifications([]);
    if (configured && memberId) {
      await getSupabaseBrowserClient().from("member_notifications").delete().eq("recipient_id", memberId);
    }
  };

  if (!readOnly && (!configured || !memberId)) return null;
  const unreadCount = notifications.filter((notification) => !notification.read_at).length;

  return (
    <aside className="notification-bell" ref={panelRef} aria-label="Notifications">
      <button
        className="notification-bell__trigger"
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} non lue${unreadCount > 1 ? "s" : ""}` : ""}`}
        aria-controls="notification-panel"
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
        {unreadCount > 0 && <span className="notification-bell__count">{unreadCount > 9 ? "9+" : unreadCount}</span>}
      </button>
      {open && (
        <>
          <button className="notification-bell__backdrop" type="button" tabIndex={-1} aria-label="Fermer les notifications" onClick={() => setOpen(false)} />
          <div id="notification-panel" className="notification-bell__panel" role="region" aria-label="Boîte de notifications" onPointerDown={(event) => event.stopPropagation()}>
            <header>
              <div><span>BOÎTE DU KLUB</span><h2>Notifications</h2></div>
              <div>
                {!readOnly && unreadCount > 0 && <button className="notification-bell__clear" type="button" onClick={() => void markRead()}>Tout marquer comme lu</button>}
                {!readOnly && notifications.length > 0 && <button className="notification-bell__clear" type="button" onClick={() => void clear()} title="Vider la corbeille">Vider</button>}
              </div>
            </header>
            {notifications.length === 0 ? (
              <div className="notification-bell__empty"><b>Rien de nouveau.</b><span>Ta boîte est parfaitement calme.</span></div>
            ) : (
              <ul>{notifications.map((notification) => {
                const present=notificationPresentation(notification.kind,notification.title);
                return <li key={notification.id} className={notification.read_at ? "" : "is-unread"} data-variant={present.variant}>
                  <Link href={notificationHref(notification.href)} onClick={() => { void markRead(notification.id); setOpen(false); }}>
                    <i className="notification-icon" aria-hidden="true"><span>{present.glyph}</span><Image src={iconPath(present.icon)} alt="" width={32} height={32} onError={event=>{event.currentTarget.hidden=true;}} /></i>
                    <span><b>{notification.title}</b><small>{notification.body}</small><time dateTime={notification.created_at}>{formatDate(notification.created_at)}</time>{!notification.read_at&&<small className="notification-unread">Non lue</small>}</span>
                  </Link>
                  {!readOnly && <button type="button" onClick={() => void remove(notification.id)} aria-label={`Supprimer : ${notification.title}`} title="Supprimer">×</button>}
                </li>;
              })}</ul>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
