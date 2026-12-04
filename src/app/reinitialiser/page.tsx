import type { Metadata } from "next";
import { PasswordRecoveryForm } from "./password-recovery-form";

export const metadata: Metadata = {
  title: "Réinitialiser mon mot de passe — DOL ZIKLUB",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return <main className="page auth-page">
    <h1>Réinitialiser mon mot de passe</h1>
    <section className="auth-panel"><PasswordRecoveryForm /></section>
  </main>;
}
