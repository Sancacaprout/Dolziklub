import { PasswordRecoveryRequest } from "@/components/auth/password-recovery-request";
import { LoginPanel } from "@/components/auth/login-panel";

export const metadata = { title: "Connexion — DOL ZIKLUB" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ retour?: string; recuperation?: string }> }) {
  const { retour, recuperation } = await searchParams;
  const returnToAdmin = retour === "admin";
  return <main className="page auth-page"><p className="eyebrow">IDENTIFIANTS DU CLUB</p><h1>La porte du<br/><em>Dol Ziklub.</em></h1>{recuperation === "1" ? <PasswordRecoveryRequest returnToAdmin={returnToAdmin} /> : <LoginPanel returnToAdmin={returnToAdmin} />}</main>;
}
