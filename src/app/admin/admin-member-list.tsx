"use client";

import Image from "next/image";
import Link from "next/link";
import { assistanceBase } from "@/lib/assistance-routing";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import styles from "./admin.module.css";

type Member = { username: string; name: string; role: string; avatarUrl: string | null; canAssist: boolean; recoveryAddress: string | null };
type Sort = "name" | "username";
const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.slice(0, 1)).join("").toLocaleUpperCase("fr") || "?";
}

export function AdminMemberList({ members, assistanceError, recoveryReady }: { members: Member[]; assistanceError: boolean; recoveryReady: boolean }) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [target, setTarget] = useState<Member | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<"assist" | "reset" | "initiate">("assist");
  const [reauth, setReauth] = useState(false);
  const [sent, setSent] = useState(false);
  const reasonInput = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const confirmation = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (target && action === "assist") reasonInput.current?.focus();
    if (target && action !== "assist") confirmation.current?.focus();
  }, [target, action]);
  const visible = useMemo(() => {
    const query = normalize(search.trim().replace(/^@/, ""));
    return members
      .filter((member) => normalize(member.name).includes(query) || normalize(member.username).includes(query))
      .sort((first, second) => collator.compare(first[sort], second[sort]) || collator.compare(first.username, second.username));
  }, [members, search, sort]);

  const assist = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!target || busy || reason.trim().length < 4) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/assistance", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: target.username, reason: reason.trim() }),
      });
      const result = await response.json();
      if (!response.ok) {
        setReauth(response.status === 428);
        throw new Error(result.error);
      }
      window.location.assign(assistanceBase);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "L’assistance est momentanément indisponible.");
      setBusy(false);
    }
  };

  function select(member: Member, selectedAction: "assist" | "reset" | "initiate", button: HTMLButtonElement) {
    trigger.current = button;
    setTarget(member);
    setAction(selectedAction);
    setReason("");
    setReauth(false);
    setSent(false);
    setMessage("");
  }

  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || busy || sent) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/password-recovery", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: action === "initiate" ? "initiate" : "send", target: target.username,
          address: action === "initiate" ? fields.get("address") : target.recoveryAddress,
          confirmed: fields.has("confirmed"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setSent(true);
      setMessage(result.message);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "L’envoi est momentanément indisponible.");
    } finally { setBusy(false); }
  }

  return <>
    {assistanceError ? <p role="alert">L’accès à l’assistance n’a pas pu être vérifié.</p> : null}
    {!recoveryReady && <p role="status">La réinitialisation par e-mail est indisponible. La configuration Brevo doit être active et ton compte doit être autorisé.</p>}
    {members.length ? <div className={styles.filters}>
      <label>Rechercher un membre
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nom ou pseudo" />
      </label>
      <label>Trier par
        <select value={sort} onChange={(event) => setSort(event.target.value === "username" ? "username" : "name")}>
          <option value="name">Nom</option>
          <option value="username">Pseudo</option>
        </select>
      </label>
    </div> : null}
    {visible.length ? <ul className={styles.list} aria-label="Membres du club">
      {visible.map((member) => <li key={member.username} className={styles.member}>
        {member.avatarUrl ? <Image unoptimized src={member.avatarUrl} alt="" className={styles.avatar} width={44} height={44} /> : <span className={styles.avatar} aria-hidden="true">{initials(member.name)}</span>}
        <div className={styles.identity}><strong>{member.name}</strong><span>@{member.username}</span></div>
        <span className={styles.role}>{member.role === "admin" ? "Administrateur" : "Membre"}</span>
        <div className={styles.memberActions}>
          {member.canAssist && <button className={styles.assist} type="button" disabled={busy}
            onClick={(event) => select(member, "assist", event.currentTarget)}>Ouvrir le compte en lecture seule</button>}
          {member.recoveryAddress ? <button className={styles.assist} type="button" disabled={busy}
            onClick={(event) => select(member, "reset", event.currentTarget)}>Envoyer un lien de réinitialisation</button>
            : recoveryReady && member.role === "member" && <button className={styles.assist} type="button" disabled={busy}
              onClick={(event) => select(member, "initiate", event.currentTarget)}>Initier une récupération</button>}
        </div>
      </li>)}
    </ul> : <p role="status">{members.length ? "Aucun membre ne correspond à la recherche." : "Aucun membre dans le répertoire."}</p>}
    {target ? <form className={styles.assistanceForm} onSubmit={action === "assist" ? assist : reset}>
      <h3 tabIndex={-1} ref={confirmation}>{action === "assist" ? "Consulter" : "Réinitialiser le mot de passe de"} {target.name}</h3>
      {action === "assist" ? <label>Motif de la consultation
        <input ref={reasonInput} value={reason} onChange={event => setReason(event.target.value)}
          placeholder="Par exemple, vérifier un thème ou un avis" minLength={4} maxLength={160} required />
      </label> : action === "initiate" ? <>
        <p>Valide l’identité de @{target.username} par un canal indépendant que tu connaissais déjà avant d’envoyer un lien.</p>
        <label>Adresse confirmée par le membre<input name="address" type="email" autoComplete="off" maxLength={254} required disabled={sent} /></label>
        <label><input name="confirmed" type="checkbox" required disabled={sent} /> J’ai vérifié l’identité par ce canal et confirmé cette adresse.</label>
      </> : <p>Un lien temporaire sera envoyé à <strong>{target.recoveryAddress}</strong> pour le compte @{target.username}.</p>}
      <div className={styles.assistanceActions}>
        <button className={styles.assist} type="button" disabled={busy} onClick={() => {
          setTarget(null); setMessage(""); trigger.current?.focus();
        }}>{sent ? "Fermer" : "Annuler"}</button>
        {!sent && !reauth && <button className={styles.assist} type="submit" disabled={busy || (action === "assist" && reason.trim().length < 4)}>
          {action === "assist" ? "Ouvrir la consultation" : "Confirmer l’envoi"}
        </button>}
        {reauth && <Link href="/connexion?retour=admin">Se reconnecter pour continuer</Link>}
      </div>
      {message ? <p role="status">{message}</p> : null}
    </form> : null}
  </>;
}
