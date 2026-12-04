"use client";

import { createClient } from "@supabase/supabase-js";
import { assistanceBase } from "@/lib/assistance-routing";

let reader: ReturnType<typeof createClient> | null = null;
const rejected = () => Response.json({ code: "42501", message: "Assistance en lecture seule." }, { status: 403 });

export function assistanceBrowserReader(url: string, key: string) {
  return reader ??= createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false, storageKey: "dol-assistance-no-auth" },
    global: {
      fetch: async (input, init) => {
        const original = new URL(input instanceof Request ? input.url : String(input));
        if (original.origin !== new URL(url).origin || !original.pathname.startsWith("/rest/v1/")) return rejected();
        const resource = original.pathname.slice("/rest/v1/".length);
        const request = new URL(assistanceBase + "/lecture", window.location.origin);
        request.search = original.search;
        const method = init?.method ?? "GET";
        if (resource.startsWith("rpc/")) {
          if (method !== "POST" && method !== "GET") return rejected();
          let parameters: Record<string, unknown> = {};
          if (typeof init?.body === "string") {
            try { parameters = JSON.parse(init.body); } catch { return rejected(); }
          }
          if (!parameters || typeof parameters !== "object" || Array.isArray(parameters)) return rejected();
          if (resource === "rpc/get_public_equipped_badges" && Object.keys(parameters).length === 1 &&
              typeof parameters.p_participant_id === "string") request.searchParams.set("p_participant_id", parameters.p_participant_id);
          else if (Object.keys(parameters).length !== 0) return rejected();
        } else if (method !== "GET") return rejected();
        request.searchParams.set("source", resource);
        const response = await fetch(request, { cache: "no-store", signal: init?.signal, credentials: "same-origin" });
        if (response.status === 401) window.location.replace(assistanceBase);
        return response;
      },
    },
  });
}
