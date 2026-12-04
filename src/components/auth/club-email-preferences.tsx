"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { emailPreferencesReveal } from "@/lib/internal-notifications";
import { emailKeys, emailTypes, type EmailType } from "@/lib/club-email/catalog";

type Preferences = {
  verified: string | null;
  pending: string | null;
  configured: boolean;
  dismissed: boolean;
  suspended: boolean;
  withdrawn: boolean;
  expired: boolean;
  tries: number;
  preferences: EmailType[];
};

const optional = emailKeys.filter(key => key !== "draw");
const endpoint = "/api/club-email/member";

export function ClubEmailPreferences() {
  const panel = useRef<HTMLElement>(null);
  const [state,setState] = useState<Preferences | null>(null);
  const [selected,setSelected] = useState<EmailType[]>([]);
  const [address,setAddress] = useState("");
  const [code,setCode] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint,{ signal:controller.signal }).then(async response => {
      if (!response.ok) return;
      const next = await response.json() as Preferences;
      setState(next);
      setSelected(next.preferences);
    }).catch(() => null);
    return () => controller.abort();
  },[]);

  const ready = state !== null;
  useEffect(() => {
    if (!ready) return;
    let frame = 0;
    let highlight = 0;
    const reveal = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const section = panel.current;
        if (!section) return;
        const header = document.querySelector(".site-header");
        const offset = (header?.getBoundingClientRect().height ?? 0) + 16;
        section.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
        window.scrollBy({top:section.getBoundingClientRect().top - offset,behavior:"instant"});
        section.dataset.emailHighlight = "true";
        window.clearTimeout(highlight);
        highlight = window.setTimeout(() => { delete section.dataset.emailHighlight; }, 2100);
      });
    };
    const onHash = () => { if (location.hash === "#notifications-email") reveal(); };
    onHash();
    window.addEventListener("hashchange", onHash);
    window.addEventListener(emailPreferencesReveal, reveal);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(highlight);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener(emailPreferencesReveal, reveal);
    };
  }, [ready]);

  const submit = async (action: string, input: Record<string,unknown> = {}) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ action,...input })});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const next = result as Preferences;
      setState(next);
      if (action === "preferences") setSelected(next.preferences);
      if (action === "issue" || action === "verify" || action === "withdraw") setCode("");
      if (action === "verify" || action === "withdraw") setAddress("");
      setMessage({
        issue:"Code envoyé. Consulte ta boîte e-mail.",
        verify:"Adresse vérifiée.",
        preferences:"Préférences enregistrées.",
        withdraw:"Adresse retirée. Les e-mails du club sont arrêtés.",
      }[action] ?? "");
    } catch (error) { setMessage(error instanceof Error ? error.message : "La modification n’a pas pu être enregistrée."); }
    finally { setBusy(false); }
  };

  if (!state) return null;
  const status = state.suspended ? "À corriger" : state.verified ? "Vérifiée" : state.pending
    ? (state.tries >= 5 || state.expired ? "À corriger" : "En attente")
    : state.withdrawn ? "Retirée" : "Non renseignée";

  return (
    <section ref={panel} className="club-email-panel club-email-preferences" aria-labelledby="notifications-email-heading">
      <header className="club-email-preferences__header">
        <h2 id="notifications-email-heading" tabIndex={-1}>Notifications par e-mail</h2>
        <p>Reçois les annonces du club et choisis les rappels qui te sont utiles.</p>
      </header>

      <section className="club-email-preferences__address" aria-labelledby="notification-address">
        <div className="club-email-address__summary">
          <div>
            <h3 id="notification-address">Adresse de notification</h3>
            {state.verified && <p>{state.verified}</p>}
          </div>
          <span className="club-email-address__status" data-verified={Boolean(state.verified && !state.suspended)}>{status}</span>
        </div>

        {!state.verified && !state.dismissed && state.configured && (
          <div className="club-email-notice">
            <p>Vérifie une adresse pour recevoir les annonces de tirage et choisir tes autres e-mails.</p>
            <button type="button" disabled={busy} onClick={() => void submit("dismiss")}>Plus tard</button>
          </div>
        )}
        {!state.configured && <p>Le service d’envoi est désactivé. Tu peux enregistrer tes préférences dès maintenant.</p>}
        {state.pending && <p>Confirmation en attente pour {state.pending}. {state.verified ? "L’adresse actuelle reste utilisée jusqu’à confirmation." : ""}</p>}

        <form className="club-email-inline" onSubmit={(event: FormEvent) => { event.preventDefault(); void submit("issue", { address }); }}>
          <label>
            {state.verified ? "Nouvelle adresse" : "Ton adresse"}
            <input type="email" autoComplete="email" maxLength={254} required value={address} onChange={event => setAddress(event.target.value)} />
          </label>
          <button type="submit" disabled={busy || !state.configured}>Envoyer un code</button>
        </form>

        {state.pending && (
          <form className="club-email-inline" onSubmit={(event: FormEvent) => { event.preventDefault(); void submit("verify", { code }); }}>
            <label>
              Code à six chiffres
              <input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value)} />
            </label>
            <button type="submit" disabled={busy || !state.configured}>Confirmer</button>
            <button type="button" disabled={busy || !state.configured} onClick={() => void submit("issue", { address: state.pending })}>Renvoyer le code</button>
          </form>
        )}

        {(state.verified || state.pending) && (
          <button className="club-email-address__withdraw" type="button" disabled={busy} onClick={() => {
            if (window.confirm("Retirer l’adresse et arrêter tous les e-mails du club ?")) void submit("withdraw");
          }}>Retirer mon adresse et arrêter les envois</button>
        )}
      </section>

      <form className="club-email-preferences__form" onSubmit={event => { event.preventDefault(); void submit("preferences", { preferences: selected }); }}>
        <fieldset className="club-email-options">
          <legend>Choisir mes e-mails</legend>
          <p>Le tirage est l’annonce essentielle du club après vérification. Pour arrêter tous les e-mails, retire ton adresse.</p>
          <div className="club-email-options__grid">
            {emailKeys.map(key => (
              <label className="club-email-option" key={key}>
                <input type="checkbox" checked={key === "draw" || selected.includes(key)} disabled={key === "draw" || busy}
                  onChange={event => setSelected(current => event.target.checked ? [...current, key] : current.filter(type => type !== key))} />
                <span>
                  <strong>{emailTypes[key][0]}</strong>
                  <small>{emailTypes[key][1]}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="club-email-inline club-email-preferences__actions">
          <button type="button" disabled={busy} onClick={() => setSelected(optional)}>Tout activer</button>
          <button type="button" disabled={busy} onClick={() => setSelected([])}>Minimum</button>
          <button type="submit" disabled={busy}>Enregistrer mes préférences</button>
        </div>
      </form>
      <p className="club-email-preferences__feedback" role="status">{message}</p>
    </section>
  );
}
