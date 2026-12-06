import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { clubEmailConfig, codeHash, emailRpc } from "@/lib/club-email/server";
import { clubSite, renderAdminPasswordRecovery, renderPasswordRecovery } from "@/lib/club-email/templates";
import { sendBrevo } from "@/lib/club-email/brevo";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const resetRpc = <T>(p_action: string, p_data: Record<string, unknown> = {}) =>
  emailRpc<T>("club_password_recovery", { p_action, p_data });
const oldResetRpc = <T>(p_action: string, args: Record<string, unknown>) =>
  emailRpc<T>("admin_password_recovery", { p_action, ...args });
type RecoveryReservation = { id: string; email: string } | { error: string } | null;
type PublicRecovery = { recovery: RecoveryReservation; alerts: { id: string; email: string }[]; needsApproval: boolean };

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export type PendingRecovery = {
  id: string;
  username: string;
  address: string;
  state: "pending" | "failed" | "accepted" | "uncertain";
  created_at: string;
  expires_at: string;
};

export async function recoveryDirectory(actor: string) {
  if (!clubEmailConfig()) return null;
  try {
    const addresses = await resetRpc<Record<string, string>>("directory", { actor });
    return Object.hasOwn(addresses, "error") ? null : addresses;
  } catch { return null; }
}

export async function pendingRecoveries(actor: string) {
  try {
    const entries = await resetRpc<PendingRecovery[] | { error: string }>("pending", { actor });
    return Array.isArray(entries) ? entries : null;
  } catch { return null; }
}

export function denyPasswordRecovery(actor: string, request: string) {
  return resetRpc<boolean>("deny", { actor, request }).then(result => result === true);
}

export async function sendPasswordRecovery(
  action: "public_request" | "admin_send" | "admin_start" | "approve",
  data: { actor?: string; target?: string; mask?: string; address?: string; network?: string; request?: string; confirmed?: boolean },
) {
  const config = clubEmailConfig();
  if (!config) return "configuration";
  const code = "r42_" + randomBytes(32).toString("base64url");
  const tokenDigest = digest(code);
  const { network, ...fields } = data;
  const rate = action === "public_request" && data.address ? {
    networkKey: codeHash("recovery", network ?? "unknown", "network"),
    addressKey: codeHash("recovery", data.address, "address"),
  } : {};
  const payload = { ...fields, ...rate, digest: tokenDigest, limit: config.limit };
  const request = action === "public_request"
    ? await emailRpc<PublicRecovery>("club_password_recovery_request", { p_data: payload })
    : { recovery: await resetRpc<RecoveryReservation>(action, payload), alerts: [], needsApproval: false };
  const { recovery: reservation, alerts, needsApproval } = request;

  try {
    if (!reservation) return "pending";
    if ("error" in reservation) return reservation.error;

    const link = new URL("/reinitialiser", clubSite);
    link.hash = new URLSearchParams({ code }).toString();
    const delivery = await sendBrevo(config, reservation.email, renderPasswordRecovery(link.href), randomUUID());
    const status = delivery.status === "accepted" || delivery.status === "uncertain" ? delivery.status : "failed";
    const recorded = await resetRpc<boolean>("delivery", { request: reservation.id, digest: tokenDigest, status });
    return recorded ? status : "configuration";
  } finally {
    if (alerts.length && data.target) {
      const content = renderAdminPasswordRecovery(data.target, needsApproval);
      const deliveries = await Promise.all(alerts.map(({ email, id }) => sendBrevo(config, email, content, id)));
      if (deliveries.some(delivery => delivery.status !== "accepted")) {
        console.warn("Alerte de récupération administrateur non confirmée par Brevo.");
      }
    }
  }
}

export function validRecoveryToken(value: unknown): value is string {
  return typeof value === "string" && (/^r42_[a-zA-Z0-9_-]{43}$/.test(value) || /^[a-f0-9]{64}$/.test(value));
}

export async function changeRecoveredPassword(token: string, password: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return "unavailable";
  // Recovery sessions never use the browser's Auth cookies.
  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8_000) }) },
  });
  const tokenDigest = digest(token);
  if (!token.startsWith("r42_")) {
    const request = await oldResetRpc<{ id: string; target: string } | null>("consume", { p_digest: tokenDigest });
    if (!request) return "expired";
    const { data, error } = await client.auth.verifyOtp({ type: "recovery", token_hash: token });
    if (error || !data.session) return "expired";
    try {
      if (data.user?.id !== request.target) return "expired";
      const updated = await client.auth.updateUser({ password });
      if (updated.error) return "rejected";
      const logout = await client.auth.signOut({ scope: "global" });
      if (logout.error) return "unavailable";
      await oldResetRpc("changed", { p_request: request.id });
      return "changed";
    } finally { await client.auth.signOut({ scope: "local" }).catch(() => undefined); }
  }

  const lease = randomUUID();
  const request = await resetRpc<{ id: string; target: string; email: string } | null>("begin", {
    digest: tokenDigest, lease,
  });
  if (!request) return "expired";
  const step = { request: request.id, digest: tokenDigest, lease };
  try {
    const { data: generated, error: issue } = await getSupabaseAdmin().auth.admin.generateLink({
      type: "recovery", email: request.email, options: { redirectTo: clubSite + "/reinitialiser" },
    });
    if (issue || generated?.user?.id !== request.target || !generated.properties?.hashed_token) return "unavailable";
    const { data, error } = await client.auth.verifyOtp({ type: "recovery", token_hash: generated.properties.hashed_token });
    if (error || data.user?.id !== request.target || !data.session) return "unavailable";
    const updated = await client.auth.updateUser({ password });
    // Auth can report the same password after an interrupted finalization.
    if (updated.error && updated.error.code !== "same_password") return "rejected";
    if (!await resetRpc<boolean>("password_confirmed", step)) return "unavailable";
    const logout = await client.auth.signOut({ scope: "global" });
    if (logout.error) return "unavailable";
    return await resetRpc<boolean>("complete", step) ? "changed" : "unavailable";
  } finally {
    await Promise.allSettled([client.auth.signOut({ scope: "local" }), resetRpc("release", step)]);
  }
}
