import "server-only";

import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { clubEmailConfig, emailRpc } from "@/lib/club-email/server";
import { clubSite, renderPasswordRecovery } from "@/lib/club-email/templates";
import { sendBrevo } from "@/lib/club-email/brevo";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const resetRpc = <T>(p_action: string, args: Record<string, unknown> = {}) =>
  emailRpc<T>("admin_password_recovery", { p_action, ...args });
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function recoveryDirectory(actor: string) {
  if (!clubEmailConfig()) return null;
  try {
    const addresses = await resetRpc<Record<string, string>>("directory", { p_actor: actor });
    return Object.hasOwn(addresses, "error") ? null : addresses;
  } catch { return null; }
}

export async function sendPasswordRecovery(actor: string, username: string, maskedAddress: string) {
  const config = clubEmailConfig();
  if (!config) return "configuration";
  const configuredCooldown = Number(process.env.PASSWORD_RECOVERY_COOLDOWN_SECONDS);
  const reservation = await resetRpc<{ id: string; email: string; target: string } | { error: string }>("reserve", {
    p_actor: actor, p_target: username, p_mask: maskedAddress, p_limit: config.limit,
    p_cooldown: Number.isInteger(configuredCooldown) && configuredCooldown > 0 ? Math.min(configuredCooldown, 3600) : 300,
  });
  if ("error" in reservation) return reservation.error;

  const request = { p_actor: actor, p_request: reservation.id };
  let status: "accepted" | "uncertain" | "failed" = "failed";
  try {
    const { data, error } = await getSupabaseAdmin().auth.admin.generateLink({
      type: "recovery", email: reservation.email, options: { redirectTo: clubSite + "/reinitialiser" },
    });
    const token = data?.properties?.hashed_token;
    if (error || data.user?.id !== reservation.target || !token || !validRecoveryToken(token)) return status;

    const ready = await resetRpc<boolean>("ready", { ...request, p_digest: digest(token) });
    if (!ready) return status;
    const link = new URL("/reinitialiser", clubSite);
    link.hash = new URLSearchParams({ code: token }).toString();
    const delivery = await sendBrevo(config, reservation.email, renderPasswordRecovery(link.href), reservation.id);
    status = delivery.status === "accepted" || delivery.status === "uncertain" ? delivery.status : "failed";
    return status;
  } finally {
    await resetRpc("finish", { ...request, p_status: status });
  }
}

export function validRecoveryToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{32,128}$/.test(value);
}

export async function changeRecoveredPassword(token: string, password: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return "unavailable";
  const request = await resetRpc<{ id: string; target: string } | null>("consume", { p_digest: digest(token) });
  if (!request) return "expired";

  // The official recovery session is scoped to this request. It never uses the site's session cookies.
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await client.auth.verifyOtp({ type: "recovery", token_hash: token });
  if (error || !data.session) return "expired";
  try {
    if (data.user?.id !== request.target) return "expired";
    const updated = await client.auth.updateUser({ password });
    if (updated.error) return "rejected";
    await resetRpc("changed", { p_request: request.id }).catch(() => undefined);
    return "changed";
  } finally {
    await client.auth.signOut({ scope: "local" }).catch(() => undefined);
  }
}
