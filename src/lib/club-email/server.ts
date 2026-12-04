import "server-only";

import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assistanceAllowsWrites } from "@/lib/admin-assistance";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendBrevo, type BrevoConfig } from "./brevo";
import { renderClubMail } from "./templates";
import type { EmailItem } from "./catalog";

export function clubEmailConfig(): BrevoConfig | null {
  const apiKey = process.env.BREVO_API_KEY;
  const sender = process.env.BREVO_SENDER_EMAIL;
  const available = Number(process.env.BREVO_FREE_DAILY_AVAILABLE);
  if (process.env.CLUB_EMAIL_ENABLED !== "1" || !process.env.SUPABASE_SERVICE_ROLE_KEY ||
      !apiKey || !validEmail(sender) || !process.env.CRON_SECRET || process.env.CRON_SECRET.length < 16 ||
      !process.env.EMAIL_VERIFICATION_SECRET || process.env.EMAIL_VERIFICATION_SECRET.length < 32 ||
      !Number.isInteger(available) || available < 1 || available > 300) return null;
  return { apiKey, sender: sender!, limit: Math.min(100, available) };
}

export function validEmail(email: unknown): email is string {
  return typeof email === "string" && email.length <= 254 && /^[^\s@<>(),;:"\\]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(email);
}

export function verifyCron(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

export function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

export function codeHash(member: string, address: string, code: string) {
  return createHmac("sha256", process.env.EMAIL_VERIFICATION_SECRET!).update(JSON.stringify([member, address, code])).digest("hex");
}

export async function clubMemberAccess({ write = false } = {}) {
  const client = await createSupabaseServerClient();
  if (!client) return null;
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error || (write && !await assistanceAllowsWrites(client))) return null;
  const { data } = await client.from("member_profiles").select("id").eq("id", user.id).maybeSingle();
  return typeof data?.id === "string" ? { client, member: data.id } : null;
}

export async function emailRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const client = getSupabaseAdmin() as SupabaseClient;
  const result = await client.rpc(name, args);
  if (result.error) throw new Error("Opération e-mail indisponible.");
  return result.data as T;
}

type StoredItem = EmailItem & { coverPath?: string | null };
type Payload = { address: string; name: string; items: StoredItem[] };

export async function drainEmailQueue(
  config: BrevoConfig, options: { immediate?: boolean; testMember?: string; max: number },
) {
  let handled = 0;
  const stopAt = Date.now() + 38_000;
  for (; handled < options.max && Date.now() < stopAt; handled++) {
    const dispatch = randomUUID();
    const claimed = await emailRpc<boolean>("club_email_claim", {
      p_dispatch: dispatch, p_limit: config.limit, p_immediate: options.immediate ?? false,
      p_test_member: options.testMember ?? null,
    });
    if (!claimed) break;
    const payload = await emailRpc<Payload | null>("club_email_payload", { p_dispatch: dispatch });
    const items = payload?.items.map(item => {
      if (!item.coverPath || !/^[\w./-]+$/.test(item.coverPath) || item.coverPath.includes("..")) return item;
      const cover = getSupabaseAdmin().storage.from("album-covers").getPublicUrl(item.coverPath).data.publicUrl;
      return { ...item, cover };
    });
    const delivery = payload && items?.length
      ? await sendBrevo(config, payload.address, renderClubMail(payload.name, items), dispatch)
      : { status: "cancelled" as const, provider: undefined, code: undefined, retry: undefined };
    await emailRpc("club_email_result", {
      p_dispatch: dispatch, p_status: delivery.status, p_provider: delivery.provider ?? null,
      p_code: delivery.code ?? null, p_retry_seconds: delivery.retry ?? null,
    });
  }
  return handled;
}

export const emailPreviewItem = (type: EmailItem["type"]): EmailItem => ({
  type, title: type === "update" ? "Exemple de mise à jour" : "Exemple d’album",
  artist: "Artiste de démonstration", proposer: "Membre exemple", draw: 42,
  href: type === "update" ? "/mises-a-jour" : type === "jukebox" ? "/jukebox" : "/tableur",
  proposalHref: type === "draw" ? "/tableur" : undefined,
  task: "Ton avis de démonstration",
  due: ["album", "global", "proposal", "verdict", "j3", "j1", "late"].includes(type)
    ? new Date(Date.now() + (type === "late" ? -1 : type === "j3" ? 72 : 12) * 3_600_000).toISOString() : undefined,
  cover: undefined,
});
