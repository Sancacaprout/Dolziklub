import { NextResponse } from "next/server";
import { assistanceBase } from "@/lib/assistance-routing";
import { assistanceCookie, assistanceCookieOptions, isAssistanceSameOrigin } from "@/lib/admin-assistance";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export function GET(request: Request) {
  const response = NextResponse.redirect(new URL(assistanceBase, request.url), 303);
  response.headers.set("Cache-Control", headers["Cache-Control"]);
  return response;
}

export async function POST(request: Request) {
  if (!isAssistanceSameOrigin(request)) return new Response("Requête refusée.", { status: 403, headers });
  const failure = () => new Response("La session n’a pas pu être fermée. Retourne à la page précédente pour réessayer.", { status: 503, headers });
  try {
    const client = await createSupabaseServerClient();
    if (!client) return failure();
    const { data, error } = await client.auth.getUser();
    if (error && ![400,401,403].includes(error.status ?? 0) && error.name !== "AuthSessionMissingError") return failure();
    if (data.user) {
      const { error: closeError } = await client.rpc("member_assistance_end");
      if (closeError) return failure();
    }
    const response = NextResponse.redirect(new URL("/admin", request.url), 303);
    response.headers.set("Cache-Control", headers["Cache-Control"]);
    response.cookies.set(assistanceCookie, "", { ...assistanceCookieOptions, maxAge: 0 });
    return response;
  } catch { return failure(); }
}
