import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/admin-access";
import { isAssistanceSameOrigin } from "@/lib/admin-assistance";
import { validEmail } from "@/lib/club-email/server";
import { denyPasswordRecovery, pendingRecoveries, sendPasswordRecovery } from "@/lib/password-recovery";

const reply = (value: object, status = 200) =>
  NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
const forbidden = () => reply({ error: "Accès administrateur requis." }, 403);

export async function GET() {
  const access = await getAdminAccess();
  if (access.status !== "admin") return forbidden();
  const entries = await pendingRecoveries(access.actorId);
  if (!entries) return reply({ error: "Les demandes de récupération sont indisponibles." }, 503);
  return reply({ entries });
}

export async function POST(request: Request) {
  if (!isAssistanceSameOrigin(request)) return reply({ error: "Requête refusée." }, 403);
  const access = await getAdminAccess();
  if (access.status !== "admin") return forbidden();
  const form = await request.json().catch(() => null);
  const { action = "send", target, address, requestId, confirmed } = form ?? {};
  const actor = access.actorId;
  const validTarget = typeof target === "string" && /^[a-z0-9]{1,80}$/.test(target);
  const validId = typeof requestId === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId);
  const invalid = () => reply({ error: "Confirmation invalide." }, 400);

  try {
    let result: string;
    if (action === "send") {
      if (!validTarget || typeof address !== "string" || address.length > 254) return invalid();
      result = await sendPasswordRecovery("admin_send", { actor, target, mask: address });
    } else if (action === "initiate") {
      const adjusted = typeof address === "string" ? address.trim().toLowerCase() : "";
      if (!validTarget || !validEmail(adjusted) || confirmed !== true) return invalid();
      result = await sendPasswordRecovery("admin_start", { actor, target, address: adjusted, confirmed });
    } else if (action === "approve" || action === "deny") {
      if (!validId || (action === "approve" && confirmed !== true)) return invalid();
      if (action === "deny") return await denyPasswordRecovery(actor, requestId)
        ? reply({ message: "Demande refusée." }) : reply({ error: "Cette demande n’est plus disponible." }, 409);
      result = await sendPasswordRecovery("approve", { actor, request: requestId, confirmed });
    } else return invalid();

    if (result === "accepted") return reply({ message: "Brevo a accepté l’envoi. La livraison reste à confirmer." });
    if (result === "uncertain") return reply({ message: "Brevo n’a pas confirmé l’envoi. Attends avant de réessayer." });
    if (result === "forbidden") return forbidden();
    if (result === "address") return reply({ error: "Cette adresse ne peut pas être utilisée pour ce compte." }, 409);
    if (result === "expired") return reply({ error: "Cette demande a expiré ou a déjà été traitée." }, 409);
    if (result === "limited") return reply({ error: "Limite d’envoi atteinte. Réessaie plus tard." }, 429);
    if (result === "configuration") return reply({ error: "Le service de récupération est indisponible." }, 503);
  } catch { /* Provider details and tokens must not be sent to the browser. */ }
  return reply({ error: "L’envoi n’a pas pu être confirmé." }, 503);
}
