"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";

export function PasswordRecoveryForm() {
  const token = useRef("");
  const [available, setAvailable] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [changed, setChanged] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const code = new URLSearchParams(window.location.hash.slice(1)).get("code");
    if (code) {
      token.current = code;
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }
    setAvailable(Boolean(token.current));
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !token.current) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    if (password !== fields.get("confirmation")) {
      setMessage("Les mots de passe doivent correspondre.");
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/reinitialiser", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: token.current, password, confirmation: fields.get("confirmation") }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error);
        return;
      }
      token.current = "";
      setChanged(true);
    } catch { setMessage("La réinitialisation est momentanément indisponible."); }
    finally { setPending(false); }
  }

  if (changed) return <p role="status">Ton mot de passe a été modifié. <Link href="/connexion">Se connecter</Link></p>;
  if (available === null) return <p role="status">Lecture du lien…</p>;
  if (!available) return <p role="alert">Ouvre le lien reçu par e-mail ou <Link href="/connexion?recuperation=1">demande un nouveau lien</Link>.</p>;

  return <form className="auth-form" onSubmit={submit}>
    <label>Nouveau mot de passe<input name="password" type="password" minLength={12} maxLength={72} autoComplete="new-password" required /></label>
    <label>Confirme le mot de passe<input name="confirmation" type="password" minLength={12} maxLength={72} autoComplete="new-password" required /></label>
    {message && <p className="auth-form__message" role="alert">{message}</p>}
    <button className="button" type="submit" disabled={pending}>{pending ? "Enregistrement…" : "Réinitialiser mon mot de passe"}</button>
  </form>;
}
