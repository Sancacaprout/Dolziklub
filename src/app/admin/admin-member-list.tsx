"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import styles from "./admin.module.css";

type Member = { username: string; name: string; role: string; avatarUrl: string | null; canAssist: boolean };
type Sort = "name" | "username";
const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.slice(0, 1)).join("").toLocaleUpperCase("fr") || "?";
}

export function AdminMemberList({ members, assistanceError }: { members: Member[]; assistanceError: boolean }) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [target, setTarget] = useState<Member | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [active, setActive] = useState(false);
  const reasonInput = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (target) reasonInput.current?.focus(); }, [target]);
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
        setActive(result.active === true);
        throw new Error(result.error);
      }
      window.location.assign("/admin/assistance");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "L’assistance est momentanément indisponible.");
      setBusy(false);
    }
  };

  const endActive = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/assistance", { method: "DELETE" });
      if (!response.ok) throw new Error();
      setActive(false);
      setMessage("Session précédente fermée. Tu peux ouvrir un nouveau diagnostic.");
    } catch { setMessage("La session n’a pas pu être fermée. Réessaie."); }
    finally { setBusy(false); }
  };

  return <>
    {assistanceError ? <p role="alert">L’accès à l’assistance n’a pas pu être vérifié.</p> : null}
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
        {member.canAssist ? <button className={styles.assist} type="button" disabled={busy} aria-label={`Assister le compte de ${member.name}`} onClick={(event) => {
          trigger.current = event.currentTarget;
          setTarget(member); setReason(""); setActive(false); setMessage("");
        }}>Assister ce compte</button> : null}
      </li>)}
    </ul> : <p role="status">{members.length ? "Aucun membre ne correspond à la recherche." : "Aucun membre dans le répertoire."}</p>}
    {target ? <form className={styles.assistanceForm} onSubmit={assist}>
      <h3>Assister {target.name}</h3>
      <label>Motif du diagnostic
        <input ref={reasonInput} value={reason} onChange={event => setReason(event.target.value)}
          placeholder="Par exemple, vérifier un thème ou un avis" minLength={4} maxLength={160} required />
      </label>
      <div className={styles.assistanceActions}>
        <button className={styles.assist} type="button" disabled={busy} onClick={() => {
          setTarget(null); setActive(false); setMessage(""); trigger.current?.focus();
        }}>Annuler</button>
        <button className={styles.assist} type="submit" disabled={busy || reason.trim().length < 4}>Ouvrir le diagnostic</button>
      </div>
      {message ? <p role="status">{message}</p> : null}
      {active ? <div className={styles.assistanceActions}><a href="/admin/assistance">Reprendre l’assistance</a><button className={styles.assist} type="button" disabled={busy} onClick={() => void endActive()}>Fermer la session précédente</button></div> : null}
    </form> : null}
  </>;
}
