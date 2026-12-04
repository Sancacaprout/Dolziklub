import { randomInt, randomUUID } from "node:crypto";
import { clubEmailConfig, clubMemberAccess, codeHash, emailRpc, sameOrigin, validEmail } from "@/lib/club-email/server";
import { emailKeys, type EmailType } from "@/lib/club-email/catalog";
import { sendBrevo } from "@/lib/club-email/brevo";
import { renderConfirmation } from "@/lib/club-email/templates";

export const dynamic = "force-dynamic";

type MemberState = { pending?: string | null; error?: string };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const errors: Record<string, string> = {
  rate: "Attends une minute avant de renvoyer un code. Si tu as atteint le plafond, réessaie plus tard.",
  budget: "Le quota d’envoi du club est atteint. Réessaie demain.",
  expired: "Ce code a expiré ou a été utilisé. Demande un nouveau code.",
  code: "Le code saisi est incorrect.",
  duplicate: "Cette adresse est déjà utilisée. Choisis une autre adresse.",
};

function memberRpc(member: string, action: string, data: Record<string, unknown> = {}) {
  return emailRpc<MemberState>("club_email_member", { p_member: member, p_action: action, p_data: data });
}

export async function GET() {
  try {
    const access = await clubMemberAccess();
    if (!access) return json({ error: "Connecte-toi pour gérer tes e-mails." }, 401);
    const {data,error} = await access.client.rpc("club_email_my_settings");
    if (error || data?.error) throw new Error("Réglages indisponibles.");
    return json({ ...data, configured: Boolean(clubEmailConfig()) });
  } catch { return json({ error: "Les réglages e-mail sont momentanément indisponibles." }, 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Requête refusée." }, 403);
  try {
    const access = await clubMemberAccess({ write: true });
    if (!access) return json({ error: "Connecte-toi pour gérer tes e-mails." }, 401);
    const { client, member } = access;
    const form = await request.json().catch(() => null);
    const action = form?.action;
    const config = clubEmailConfig();
    let state: MemberState;
    if (action === "issue" || action === "verify") {
      if (!config) return json({ error: "La vérification par e-mail est indisponible." }, 503);
      if (action === "issue") {
        const address = typeof form.address === "string" ? form.address.trim().toLowerCase() : "";
        if (!validEmail(address)) return json({ error: "Saisis une adresse e-mail valide." }, 400);
        const code = String(randomInt(0, 1_000_000)).padStart(6,"0");
        state = await memberRpc(member,"issue",{
          address, hash: codeHash(member,address,code), addressKey: codeHash("address",address,"rate"), limit: config.limit,
        });
        if (!state.error) {
          const delivery = await sendBrevo(config,address,renderConfirmation(code),randomUUID());
          if (delivery.status !== "accepted") return json({ error: "L’envoi du code n’a pas pu être confirmé. Attends une minute avant de réessayer." }, 503);
        }
      } else {
        if (typeof form.code !== "string" || !/^\d{6}$/.test(form.code)) return json({ error: "Saisis les six chiffres du code." }, 400);
        const { pending } = await memberRpc(member,"read");
        if (!pending) return json({ error: errors.expired }, 409);
        state = await memberRpc(member,"verify",{ address: pending, hash: codeHash(member,pending,form.code) });
      }
    } else if (action === "preferences") {
      if (!Array.isArray(form.preferences) || form.preferences.length > emailKeys.length ||
          form.preferences.some((type: EmailType) => type === "draw" || !emailKeys.includes(type))) {
        return json({ error: "Les préférences sont invalides." }, 400);
      }
      const {data,error} = await client.rpc("club_email_my_settings",{p_action:action,p_data:{preferences:form.preferences}});
      if(error) throw new Error("Réglages indisponibles.");
      state = data;
    } else if (action === "withdraw" || action === "dismiss") {
      const {data,error} = await client.rpc("club_email_my_settings",{p_action:action});
      if(error) throw new Error("Réglages indisponibles.");
      state = data;
    } else return json({ error: "Action inconnue." }, 400);
    if (state.error) return json({ error: errors[state.error] ?? "Cette demande n’a pas pu être traitée." }, ["rate","budget"].includes(state.error) ? 429 : 409);
    return json({ ...state, configured: Boolean(config) });
  } catch { return json({ error: "Les réglages e-mail sont momentanément indisponibles." }, 503); }
}
