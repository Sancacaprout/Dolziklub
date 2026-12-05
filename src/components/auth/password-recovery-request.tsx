"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

export function PasswordRecoveryRequest({ returnToAdmin }: { returnToAdmin: boolean }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const fields = new FormData(event.currentTarget);
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/mot-de-passe-oublie", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: fields.get("email"), username: fields.get("username") }),
      });
      const result = await response.json();
      if (!response.ok) setError(result.error);
      else setMessage(result.message);
    } catch { setError("La demande est momentanément indisponible."); }
    finally { setLoading(false); }
  }

  return <section className="auth-panel">
    <p className="eyebrow">ACCÈS MEMBRE</p>
    <h2>Mot de passe oublié ?</h2>
    {message ? <p role="status">{message}</p> : <form className="auth-form" onSubmit={submit}>
      <label>Adresse e-mail<input name="email" type="email" maxLength={254} autoComplete="email" required /></label>
      <label>Pseudo du compte<input name="username" maxLength={80} autoComplete="username" required /></label>
      {error && <p className="auth-form__message" role="alert">{error}</p>}
      <button className="button" type="submit" disabled={loading}>{loading ? "Envoi de la demande…" : "Demander un lien de récupération"}</button>
    </form>}
    <Link className="text-link" href={returnToAdmin ? "/connexion?retour=admin" : "/connexion"}>Retour à la connexion</Link>
  </section>;
}
