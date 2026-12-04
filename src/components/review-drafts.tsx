"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { usePathname } from "next/navigation";
import { inAssistance } from "@/lib/assistance-routing";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import styles from "./review-drafts.module.css";
import { createReviewDraft, draftFingerprint, draftKeys, type DraftFields, type DraftSnapshot, type DraftTarget } from "@/lib/review-drafts";

const ReviewDraftMember = createContext<string | null | undefined>(null);
const draftEvent = "dolziklub:local-review-draft";
const openKeys = new Map<string, number>();
const store = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
  removeItem: (key: string) => window.localStorage.removeItem(key),
};

export function ReviewDraftProvider({ memberId, disabled, children }: { memberId?: string; disabled?: boolean; children: ReactNode }) {
  const assistance = inAssistance(usePathname());
  const requested = disabled || assistance || !isSupabaseConfigured() ? null : memberId ?? null;
  const [access, setAccess] = useState<{ requested: string; member: string | null }>();
  useEffect(() => {
    if (!requested) return;
    let valid = true;
    let revision = 0;
    let timer: ReturnType<typeof setTimeout>;
    const client = getSupabaseBrowserClient();
    const check = () => {
      clearTimeout(timer);
      const sequence = ++revision;
      timer = setTimeout(async () => {
        try {
          const [{ data: auth, error: authError }, { data: active, error }] = await Promise.all([
            client.auth.getUser(), client.rpc("member_assistance_active", undefined, { get: true }),
          ]);
          if (valid && sequence === revision) setAccess({ requested, member: !authError && !error && active === false
            && auth.user?.id === requested ? requested : null });
        } catch { if (valid && sequence === revision) setAccess({ requested, member: null }); }
      }, 0);
    };
    check();
    const { data: listener } = client.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      if (event === "SIGNED_OUT" || (event === "SIGNED_IN" && session?.user.id !== requested)) {
        ++revision;
        clearTimeout(timer);
        setAccess({ requested, member: null });
      } else if (event === "SIGNED_IN") check();
    });
    const restore = () => { if (!document.hidden) check(); };
    document.addEventListener("visibilitychange", restore);
    return () => { valid = false; clearTimeout(timer); listener.subscription.unsubscribe(); document.removeEventListener("visibilitychange", restore); };
  }, [requested]);

  const owner = !requested ? null : access?.requested === requested ? access.member : undefined;
  return <ReviewDraftMember.Provider value={owner}>{children}</ReviewDraftMember.Provider>;
}

export function useReviewDraftMember() { return useContext(ReviewDraftMember); }

export function clearClosedReviewDrafts(owner: string | null | undefined, targets: DraftTarget[]) {
  if (!owner) return;
  for (const target of targets) {
    for (const key of draftKeys(owner, target, "new")) {
      try {
        const exists = store.getItem(key) !== null;
        if (!exists && !openKeys.has(key)) continue;
        window.dispatchEvent(new CustomEvent(draftEvent, { detail: { key, closed: true } }));
        if (exists) store.removeItem(key);
      } catch { /* Recheck when the browser next permits local storage. */ }
    }
  }
}

type Current<T> = { fields: T; version?: string };
type DraftConfig<T> = Current<T> & { target: DraftTarget | null; mode: "new" | "edit"; check?: () => Promise<Current<T>> };

export function useReviewDraft<T extends DraftFields>({ fields, version, target, mode, check }: DraftConfig<T>) {
  const owner = useReviewDraftMember();
  const keys = owner && target ? draftKeys(owner, target, mode) : null;
  const primary = keys?.[0] ?? "";
  const alternative = keys?.[1] ?? "";
  const base = draftFingerprint(fields, version);
  const scope = target ? `${target.family}:${target.id}:${mode}` : "";
  const [snapshot, setSnapshot] = useState<(DraftSnapshot<T> & { key: string }) | null>(null);
  const [temporary, setTemporary] = useState<{ scope: string; fields: T } | null>(null);
  const [checkError, setCheckError] = useState("");
  const publishing = useRef(false);
  const current = useRef<ReturnType<typeof createReviewDraft<T>> | null>(null);
  const baseline = useRef({ fields, base });
  const flush = useCallback(() => current.current?.flush(), []);
  useEffect(() => {
    if (baseline.current.base === base) return;
    baseline.current = { fields, base };
    current.current?.rebase(fields, base);
  }, [fields, base]);

  useEffect(() => {
    if (!primary) return;
    const source = globalThis.crypto.randomUUID();
    const keys = [primary, alternative] as const;
    for (const key of keys) openKeys.set(key, (openKeys.get(key) ?? 0) + 1);
    let session: ReturnType<typeof createReviewDraft<T>> | undefined;
    const start = window.setTimeout(() => {
      session = createReviewDraft({
        storage: store, keys, initial: baseline.current.fields, base: baseline.current.base,
        announce: value => setSnapshot({ ...value, key: primary }),
        changed: key => window.dispatchEvent(new CustomEvent(draftEvent, { detail: { key, source } })),
        makeRevision: () => globalThis.crypto.randomUUID(),
      });
      current.current = session;
    }, 0);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === primary || event.key === alternative) session?.externalChange();
    };
    const onLocal = (event: Event) => {
      const { key, source: actor, closed } = (event as CustomEvent<{ key: string; source?: string; closed?: boolean }>).detail;
      if (actor === source || (key !== primary && key !== alternative)) return;
      if (closed) session?.close();
      else session?.externalChange();
    };
    const onVisibility = () => { if (document.hidden) session?.flush(); };
    const onPageHide = () => { session?.flush(); };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (session?.flush() === false) { event.preventDefault(); event.returnValue = ""; }
    };
    const onNavigate = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href], .sheet-tabs button[role=tab], .bonus-saved-review > summary") : null;
      if (!link || link.getAttribute("target") === "_blank" || link.getAttribute("href")?.startsWith("#")) return;
      if (session?.flush() === false && !window.confirm("Le brouillon n’a pas été enregistré. Quitter quand même ?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(draftEvent, onLocal);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("click", onNavigate, true);
    return () => {
      window.clearTimeout(start);
      session?.dispose();
      for (const key of keys) {
        const count = openKeys.get(key) ?? 0;
        if (count < 2) openKeys.delete(key);
        else openKeys.set(key, count - 1);
      }
      if (current.current === session) current.current = null;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(draftEvent, onLocal);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("click", onNavigate, true);
    };
  }, [primary, alternative]);

  const shown = primary && snapshot?.key === primary ? snapshot : null;
  const values = shown?.fields ?? (!primary && temporary?.scope === scope ? temporary.fields : fields);
  const ready = !target || (owner !== undefined && (!primary || !!shown));
  return {
    active: Boolean(primary), ready, fields: values, status: shown?.status ?? "idle", hasDraft: shown?.hasDraft ?? false, checkError,
    update<K extends keyof T>(field: K, value: T[K]) {
      if (!ready) return;
      setCheckError("");
      if (current.current && primary) current.current.changeField(field, value);
      else setTemporary(previous => ({ scope, fields: { ...(previous?.scope === scope ? previous.fields : values), [field]: value } }));
    },
    flush,
    discard() { setCheckError(""); current.current?.discard(); },
    resolve(keep: boolean) { current.current?.resolveStorage(keep); },
    acceptBase() { setCheckError(""); current.current?.acceptBase(); },
    async prepare() {
      if (!ready || publishing.current) return null;
      const session = current.current;
      if (!session) return { fields: values, onPublished: () => undefined };
      session.flush();
      if (!session.canPublish()) return null;
      const submission = session.value();
      publishing.current = true;
      setCheckError("");
      try {
        if (check) {
          const fresh = await check();
          if (session !== current.current) return null;
          session.rebase(fresh.fields, draftFingerprint(fresh.fields, fresh.version), true);
          if (!session.canPublish()) return null;
        }
        if (session.value() !== submission) {
          setCheckError("Le brouillon a changé pendant la vérification. Vérifie ton texte puis réessaie.");
          return null;
        }
        return { fields: submission, onPublished: session.confirmPublication() };
      } catch {
        setCheckError("Impossible de vérifier l’avis publié. Ton texte a été conservé dans le formulaire.");
        return null;
      } finally { publishing.current = false; }
    },
  };
}

type DraftControls = Pick<ReturnType<typeof useReviewDraft>, "active" | "ready" | "status" | "hasDraft" | "fields" | "checkError" | "discard" | "resolve" | "acceptBase" | "flush">;

const draftLabels = {
  idle: "", pending: "Enregistrement…", saved: "Brouillon enregistré", restored: "Brouillon restauré",
  error: "Brouillon non enregistré", conflict: "Un autre onglet a modifié ce brouillon.",
  changed: "L’avis publié a changé depuis ce brouillon.",
};

export function ReviewDraftNotice({ draft }: { draft: DraftControls }) {
  if (!draft.active || !draft.ready) return null;
  const { status, fields } = draft;
  return <div className={styles.notice}>
    <small>Sur cet appareil uniquement. Sur un appareil partagé, pense à supprimer le brouillon.</small>
    {(draftLabels[status] || draft.checkError) && <small role="status">{draftLabels[status]} {draft.checkError}</small>}
    {status === "conflict" ? <div>
      <button type="button" className="sheet-entry-action" onClick={() => draft.resolve(false)}>Charger la version enregistrée</button>
      <button type="button" className="sheet-entry-action" onClick={() => draft.resolve(true)}>Garder ma version</button>
    </div> : null}
    {status === "changed" && <button type="button" className="sheet-entry-action" onClick={draft.acceptBase}>Garder mon texte avant de publier</button>}
    {status === "error" && <>
      <button type="button" className="sheet-entry-action" onClick={draft.flush}>Réessayer</button>
      <details><summary>Copier mon brouillon</summary>
        <textarea readOnly aria-label="Copie du brouillon" value={Object.values(fields).filter(value => value !== "").join("\n\n")}
          onFocus={event => event.currentTarget.select()} />
      </details>
    </>}
    {draft.hasDraft && status !== "conflict" && <button type="button" className="sheet-entry-action" onClick={() => {
      if (window.confirm("Supprimer ce brouillon de cet appareil ?")) draft.discard();
    }}>Supprimer le brouillon</button>}
  </div>;
}
