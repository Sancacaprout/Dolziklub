"use client";

import { createBrowserClient } from "@supabase/ssr";
import { inAssistance } from "@/lib/assistance-routing";
import { assistanceBrowserReader } from "./assistance-browser";

let client: ReturnType<typeof createBrowserClient> | null = null;

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export function getSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase n’est pas configuré.");
  if (typeof window !== "undefined" && inAssistance(window.location.pathname)) return assistanceBrowserReader(url, key);
  return client ??= createBrowserClient(url, key);
}
