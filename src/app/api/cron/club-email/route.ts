import { clubEmailConfig, drainEmailQueue, emailRpc, verifyCron } from "@/lib/club-email/server";

import { maintainWrapped } from "@/lib/wrapped-server";
import { wrappedEnabled } from "@/lib/wrapped-calendar";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyCron(request)) return new Response(null,{ status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({status:"disabled"});
  if (wrappedEnabled()) await maintainWrapped().catch(() => {
    console.error("wrapped_maintenance_failed");
  });
  try {
    const started = await emailRpc<boolean>("club_email_cron",{});
    if (!started) return Response.json({ status: "already-run" });
    const config = clubEmailConfig();
    if (!config) {
      await emailRpc("club_email_cron",{ p_finish: "disabled" });
      return Response.json({ status: "disabled" });
    }
    const handled = await drainEmailQueue(config,{ max: 100 });
    await emailRpc("club_email_cron",{ p_finish: `processed:${handled}` });
    return Response.json({ status: "processed", handled });
  } catch {
    await emailRpc("club_email_cron",{ p_finish: "error" }).catch(() => null);
    return Response.json({ status: "error" },{ status: 503 });
  }
}
