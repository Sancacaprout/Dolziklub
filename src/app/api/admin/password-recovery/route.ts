import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/admin-access";
import { isAssistanceSameOrigin } from "@/lib/admin-assistance";
import { sendPasswordRecovery } from "@/lib/password-recovery";

const reply = (value: object, status = 200) =>
  NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!isAssistanceSameOrigin(request)) return reply({ error: "Requête refusée." }, 403);
  const access = await getAdminAccess();
  if (access.status !== "admin") return reply({ error: "Accès administrateur requis." }, 403);
  const input = await request.json().catch(() => null);
  const { target, address } = input ?? {};
  if (typeof target !== "string" || !/^[a-z0-9]{1,80}$/.test(target) ||
      typeof address !== "string" || address.length > 254) return reply({ error: "Confirmation invalide." }, 400);

  try {
    const result = await sendPasswordRecovery(access.actorId, target, address);
    if (result === "accepted") return reply({ message: "Brevo a accepté l’envoi. La livraison reste à confirmer." });
    if (result === "uncertain") return reply({ message: "Brevo n’a pas confirmé l’envoi. Attends avant de réessayer." });
    if (result === "forbidden") return reply({ error: "Accès administrateur requis." }, 403);
    if (result === "address") return reply({ error: "Aucune adresse de récupération vérifiée pour ce compte." }, 409);
    if (result === "limited") return reply({ error: "Limite d’envoi atteinte. Réessaie plus tard." }, 429);
    if (result === "configuration") return reply({ error: "Le service Brevo n’est pas configuré." }, 503);
  } catch { /* The response must never include provider details or tokens. */ }
  return reply({ error: "L’envoi n’a pas pu être confirmé." }, 503);
}
