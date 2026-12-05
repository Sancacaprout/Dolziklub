"use client";

import { useState, type FormEvent } from "react";
import type { PendingRecovery } from "@/lib/password-recovery";
import styles from "./admin.module.css";

const format = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });
const statusLabels = {
  pending: "Identité et adresse à vérifier",
  failed: "Envoi non confirmé",
  accepted: "Envoi accepté · adresse à vérifier lors de la réinitialisation",
  uncertain: "Envoi incertain · adresse à vérifier lors de la réinitialisation",
};

export function AdminRecoveryRequests({ initial }: { initial: PendingRecovery[] }) {
  const [entries, setEntries] = useState(initial);
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function decide(event: FormEvent<HTMLFormElement>, requestId: string) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/password-recovery", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: fields.get("action"), requestId, confirmed: fields.has("confirmed") }),
      });
      const result = await response.json();
      if (!response.ok) { setMessage(result.error); return; }
      setActive(null);
      setMessage(result.message);
      const refreshed = await fetch("/api/admin/password-recovery");
      if (refreshed.ok) setEntries((await refreshed.json()).entries);
    } catch { setMessage("L’état de la demande n’a pas pu être actualisé."); }
    finally { setBusy(false); }
  }

  return <>
    <p className={styles.notice}>Confirme l’identité du membre par un canal indépendant que tu connaissais avant la demande. Le lien envoyé sert ensuite à prouver la possession de la boîte.</p>
    {entries.length === 0 && <p>Aucune demande active.</p>}
    <ul className={styles.list}>
      {entries.map(entry => <li key={entry.id}>
        <form className={styles.assistanceForm} onSubmit={event => void decide(event, entry.id)}>
          <strong>@{entry.username} · {entry.address}</strong>
          <p>{statusLabels[entry.state]} · Demandé le {format.format(new Date(entry.created_at))} · Expire le {format.format(new Date(entry.expires_at))}</p>
          <div className={styles.assistanceActions}>
            {active === entry.id ? <>
              <label><input type="checkbox" name="confirmed" /> J’ai vérifié l’identité de ce membre par un canal indépendant et confirmé cette adresse.</label>
              <button className={styles.assist} type="submit" name="action" value="approve" disabled={busy}>Confirmer l’envoi</button>
              <button className={styles.assist} type="submit" name="action" value="deny" disabled={busy}>Refuser</button>
              <button className={styles.assist} type="button" onClick={() => setActive(null)} disabled={busy}>Annuler</button>
            </> : <button className={styles.assist} type="button" onClick={() => setActive(entry.id)} disabled={busy}>
              {entry.state === "pending" ? "Examiner la demande" : "Examiner ou renvoyer"}
            </button>}
          </div>
        </form>
      </li>)}
    </ul>
    {message && <p role="status">{message}</p>}
  </>;
}
