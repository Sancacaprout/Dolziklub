import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/admin-access";
import { assistanceBase } from "@/lib/assistance-routing";
import { assistanceCookie, assistanceCookieOptions, assistanceHash, createAssistanceToken, isAssistanceSameOrigin } from "@/lib/admin-assistance";

const json = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!isAssistanceSameOrigin(request)) return json({ error: "Requête refusée." }, 403);
  const access = await getAdminAccess({ allowAssistance: true });
  if (access.status !== "admin") return json({ error: "Accès administrateur requis." }, 403);
  const body = await request.json().catch(() => null);
  const { target, reason } = body ?? {};
  if (typeof target !== "string" || !/^[a-z0-9]{1,80}$/.test(target) ||
      typeof reason !== "string" || reason.trim().length < 4 || reason.length > 160) {
    return json({ error: "Indique le membre et un motif de 4 à 160 caractères." }, 400);
  }

  const token = createAssistanceToken();
  const { data, error } = await access.client.rpc("member_assistance_start", {
    p_target: target, p_reason: reason.trim(), p_token_hash: assistanceHash(token),
  });
  if (error) return json({ error: "L’assistance est momentanément indisponible." }, 503);
  if (data === "reauth") return json({ error: "Reconnecte-toi avec ton mot de passe administrateur pour ouvrir la consultation." }, 428);
  if (data === "target") return json({ error: "Ce compte ne peut pas être assisté." }, 409);
  if (data !== "started") return json({ error: "Accès à l’assistance refusé." }, 403);

  const response = json({ href: assistanceBase });
  response.cookies.set(assistanceCookie, token, assistanceCookieOptions);
  return response;
}

export async function DELETE(request: Request) {
  if (!isAssistanceSameOrigin(request)) return json({ error: "Requête refusée." }, 403);
  const access = await getAdminAccess({ allowAssistance: true });
  if (access.status !== "admin") return json({ error: "Accès administrateur requis." }, 403);
  const { error } = await access.client.rpc("member_assistance_end");
  if (error) return json({ error: "La session n’a pas pu être fermée. Réessaie." }, 503);
  const response = json({ closed: true });
  response.cookies.set(assistanceCookie, "", { ...assistanceCookieOptions, maxAge: 0 });
  return response;
}
