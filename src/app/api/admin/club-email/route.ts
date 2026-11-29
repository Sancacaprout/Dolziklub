import { after } from "next/server";
import { getAdminAccess } from "@/lib/admin-access";
import { emailKeys, type EmailType } from "@/lib/club-email/catalog";
import { clubEmailConfig, drainEmailQueue, emailPreviewItem, emailRpc, sameOrigin } from "@/lib/club-email/server";
import { renderClubMail } from "@/lib/club-email/templates";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const json = (value: unknown, status = 200) => Response.json(value,{ status, headers: { "Cache-Control": "no-store" } });
type AdminResult = { error?: string; queued?: number };
const failures: Record<string,string> = {
  unverified: "Vérifie d’abord ta propre adresse de notification.",
  unpublished: "Cette mise à jour n’est pas publiée.",
  disabled: "Les e-mails du club sont désactivés.",
  changed: "Le nombre de destinataires a changé. Demande un nouvel aperçu.",
};

export async function GET(request: Request) {
  const access = await getAdminAccess();
  if (access.status !== "admin") return json({ error: "Accès administrateur requis." }, 403);
  try {
    const { searchParams } = new URL(request.url);
    const preview = searchParams.get("preview") as EmailType | null;
    if (preview && emailKeys.includes(preview)) return json(renderClubMail("Membre exemple",[emailPreviewItem(preview)]));
    const status = searchParams.get("status");
    const { data,error } = await access.client.rpc("club_email_admin_settings",{p_action:"read",p_data:{status}});
    if (error || data?.error) throw new Error("Diagnostics indisponibles.");
    const config = clubEmailConfig();
    return json({ ...data, configured: Boolean(config), limit: config?.limit ?? 100 });
  } catch { return json({ error: "Le service e-mail est momentanément indisponible." },503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({error:"Requête refusée."},403);
  const access = await getAdminAccess();
  if (access.status !== "admin") return json({error:"Accès administrateur requis."},403);
  const form = await request.json().catch(() => null);
  const action = form?.action;
  const config = clubEmailConfig();
  if (!["configure","release-preview","release-send","remind","test"].includes(action) ||
      (action === "configure" && (typeof form.enabled !== "boolean" || !Number.isInteger(form.lateDays) || form.lateDays<3 || form.lateDays>30)) ||
      (["release-preview","release-send"].includes(action) && (typeof form.id !== "string" || form.id.length>100)) ||
      (action === "release-send" && (form.confirmed !== true || !Number.isInteger(form.recipientCount) || form.recipientCount<1))) {
    return json({error:"Paramètres invalides."},400);
  }
  if (!config && (["release-send","remind","test"].includes(action) || (action === "configure" && form.enabled))) {
    return json({error:"Configuration Brevo et secrets de production requis."},409);
  }
  try {
    const values = { id:form.id,recipientCount:form.recipientCount,enabled:form.enabled,lateDays:form.lateDays };
    let result: AdminResult;
    if (action==="release-preview" || (action==="configure" && !form.enabled)) {
      const {data,error} = await access.client.rpc("club_email_admin_settings",{p_action:action,p_data:values});
      if(error) throw new Error("Réglages indisponibles.");
      result = data;
    } else result = await emailRpc<AdminResult>("club_email_admin",{p_actor:access.actorId,p_action:action,p_data:values});
    if (result.error) return json({error:failures[result.error] ?? "L’action e-mail a été refusée."},409);
    if (config && result.queued && ["release-send","remind","test"].includes(action)) {
      after(() => drainEmailQueue(config,{
        immediate: action === "release-send", testMember: action === "test" ? access.actorId : undefined, max:16,
      }).catch(() => null));
    }
    return json(result);
  } catch { return json({error:"Le service e-mail est momentanément indisponible."},503); }
}
