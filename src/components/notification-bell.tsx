"use client";

import Link from "@/components/club-link";
import type { AssistanceNotice } from "@/lib/assistance-context";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { createDeferredAuthSync } from "@/lib/supabase/deferred-auth-sync";
import { emailPreferencesReveal, notificationEmailAction, notificationHref, notificationPresentation } from "@/lib/internal-notifications";
import { emailPreferencesPath, iconPath } from "@/lib/club-email/catalog";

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
  const [totalUnread, setTotalUnread] = useState(0);
  const request = useRef(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!configured) return;
    const sequence = ++request.current;
    const client = getSupabaseBrowserClient();
    const [list, unread] = await Promise.all([
      client.from("member_notifications").select("id, kind, title, body, href, read_at, created_at")
        .order("created_at", { ascending: false }).limit(50),
      client.from("member_notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    ]);
    if (sequence !== request.current) return;
    const items = (list.data ?? []) as Notification[];
    if (!list.error) setNotifications(items);
    if (unread.count !== null) setTotalUnread(unread.count);
    else if (!list.error) setTotalUnread(items.filter(row => !row.read_at).length);
  }, [configured]);

  useEffect(() => {
    if (!configured) return;
    const supabase = getSupabaseBrowserClient();
    const syncMember = async () => {
      const { data } = await supabase.auth.getUser();
      setMemberId(data.user?.id ?? null);
      if (data.user) await loadNotifications();
      else { ++request.current; setNotifications([]); setTotalUnread(0); }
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
    if (!configured || !memberId || (id && !notifications.some(item => item.id === id && !item.read_at))) return;
    ++request.current;
    const readAt = new Date().toISOString();
    setNotifications(current => current.map(item =>
      !item.read_at && (!id || item.id === id) ? { ...item, read_at: readAt } : item));
    setTotalUnread(current => id ? Math.max(0, current - 1) : 0);
    const update = getSupabaseBrowserClient().from("member_notifications").update({ read_at: readAt })
      .eq("recipient_id", memberId).is("read_at", null);
    const { error } = await (id ? update.eq("id", id) : update);
    if (error) await loadNotifications();
  }, [configured, loadNotifications, memberId, notifications]);

  const toggle = () => {
    setOpen(!open);
  };

  const remove = async (id: string) => {
    if (!configured) return;
    ++request.current;
    const unseen = notifications.some(item => item.id === id && !item.read_at);
    if (unseen) setTotalUnread(current => Math.max(0, current - 1));
    setNotifications(current => current.filter(item => item.id !== id));
    const { error } = await getSupabaseBrowserClient().from("member_notifications").delete().eq("id", id);
    if (error) await loadNotifications();
  };

  const clear = async () => {
    if (!configured || !memberId) return;
    ++request.current;
    setNotifications([]);
    setTotalUnread(0);
    const { error } = await getSupabaseBrowserClient().from("member_notifications").delete().eq("recipient_id", memberId);
    if (error) await loadNotifications();
  };

  if (!readOnly && (!configured || !memberId)) return null;
  const unreadCount = readOnly ? notifications.filter(item => !item.read_at).length : totalUnread;

  return (
    <aside className="notification-bell" ref={panelRef} aria-label="Notifications">
      <button
        className="notification-bell__trigger"
        data-unread={unreadCount > 0 || undefined}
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
                const href = notificationHref(notification.href);
                const isEmailAction = !readOnly && href === emailPreferencesPath;
                return <li key={notification.id} className={notification.read_at ? "" : "is-unread"} data-variant={present.variant}>
                  <Link href={href} onClick={() => {
                    void markRead(notification.id);
                    if (isEmailAction && window.location.pathname === "/compte") window.dispatchEvent(new Event(emailPreferencesReveal));
                    setOpen(false);
                  }}>
                    <i className="notification-icon" aria-hidden="true"><span>{present.glyph}</span><Image src={iconPath(present.icon)} alt="" width={32} height={32} onError={event=>{event.currentTarget.hidden=true;}} /></i>
                    <span><b>{notification.title}</b><small>{notification.body}</small>{isEmailAction && <small className="notification-email-action">{notificationEmailAction(notification.title)} ↗</small>}<time dateTime={notification.created_at}>{formatDate(notification.created_at)}</time>{!notification.read_at&&<small className="notification-unread">Non lue</small>}</span>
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
