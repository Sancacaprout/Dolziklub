import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { inAssistance } from "@/lib/assistance-routing";

export async function proxy(request: NextRequest) {
  if (inAssistance(request.nextUrl.pathname) && request.method !== "GET" && request.method !== "HEAD") {
    return new NextResponse("Mode assistance en lecture seule.", { status: 405, headers: { "Cache-Control": "private, no-store" } });
  }
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const client = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of values) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });

  await client.auth.getClaims();
  if (inAssistance(request.nextUrl.pathname)) {
    const scripts = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'" + scripts +
      "; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  }
  return response;
}

export const config = { matcher: ["/admin/:path*"] };
