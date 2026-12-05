import { isIP } from "node:net";
import { after } from "next/server";
import { normalizeUsername } from "@/lib/auth/username";
import { sameOrigin, validEmail } from "@/lib/club-email/server";
import { sendPasswordRecovery } from "@/lib/password-recovery";

export const maxDuration = 30;

const reply = (data: object, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Requête refusée." }, 403);
  const input = await request.json().catch(() => null);
  const username = typeof input?.username === "string" && input.username.length <= 80 ? normalizeUsername(input.username) : "";
  const address = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!username || !validEmail(address)) return reply({ error: "Saisis ton adresse e-mail et le pseudo de ton compte." }, 400);

  const forwardedIp = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for")?.trim() : undefined;
  after(async () => {
    try {
      await sendPasswordRecovery("public_request", {
        target: username, address, network: forwardedIp && isIP(forwardedIp) ? forwardedIp : undefined,
      });
    } catch { /* The public response must be independent of account and transport state. */ }
  });
  return reply({ message: "Si les informations permettent de récupérer ton compte, tu recevras les instructions par e-mail. Si ton adresse n’est pas encore associée, une validation pourra être nécessaire. Tu peux contacter l’administration du club." });
}
