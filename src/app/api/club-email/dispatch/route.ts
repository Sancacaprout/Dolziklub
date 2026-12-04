import { after } from "next/server";
import { clubEmailConfig, clubMemberAccess, drainEmailQueue, sameOrigin } from "@/lib/club-email/server";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const config = clubEmailConfig();
  if (!config) return new Response(null, { status: 204 });
  if (!await clubMemberAccess({ write: true }).catch(() => null)) return new Response(null, { status: 401 });
  after(() => drainEmailQueue(config,{ immediate: true, max: 16 }).catch(() => null));
  return new Response(null, { status: 202 });
}
