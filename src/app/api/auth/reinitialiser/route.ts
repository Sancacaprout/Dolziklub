import { NextResponse } from "next/server";
import { isAssistanceSameOrigin } from "@/lib/admin-assistance";
import { changeRecoveredPassword, validRecoveryToken } from "@/lib/password-recovery";

const reply = (value: object, status = 200) =>
  NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!isAssistanceSameOrigin(request)) return reply({ error: "Requête refusée." }, 403);
  const input = await request.json().catch(() => null);
  const { code, password, confirmation } = input ?? {};
  if (!validRecoveryToken(code)) return reply({ error: "Lien expiré, invalide ou déjà utilisé." }, 400);
  if (typeof password !== "string" || password.length < 12 || Buffer.byteLength(password) > 72) {
    return reply({ error: "Choisis un mot de passe de 12 caractères minimum et de 72 octets maximum." }, 400);
  }
  if (password !== confirmation) {
    return reply({ error: "Les mots de passe doivent correspondre." }, 400);
  }
  try {
    const result = await changeRecoveredPassword(code, password);
    if (result === "changed") return reply({ changed: true });
    if (result === "expired") return reply({ error: "Lien expiré, invalide ou déjà utilisé. Demande un nouveau lien depuis la page de connexion." }, 400);
    if (result === "rejected") return reply({ error: "Mot de passe refusé par Supabase. Demande un nouveau lien à l’administration." }, 400);
  } catch { /* Return a generic error without provider data. */ }
  return reply({ error: "La réinitialisation est momentanément indisponible." }, 503);
}
